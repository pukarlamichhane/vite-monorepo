import type { Playbook } from "@workspace/schemas"

import { hashPassword } from "./auth/passwords.js"
import { config } from "./config.js"
import { prisma } from "./db/prisma.js"

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600_000)
const daysAgo = (days: number) => new Date(Date.now() - days * 86400_000)

function node(
  id: string,
  type: Playbook["nodes"][number]["type"],
  label: string,
  x: number,
  y: number,
  nodeConfig: Record<string, unknown> = {}
): Playbook["nodes"][number] {
  return { id, type, label, config: nodeConfig, position: { x, y } }
}

function edge(id: string, source: string, target: string, sourceHandle?: string) {
  return { id, source, target, sourceHandle: sourceHandle ?? null, targetHandle: null }
}

const phishingFlow: Playbook = {
  version: 1,
  nodes: [
    node("trigger", "trigger", "Phishing alert", 40, 180, { source: "manual" }),
    node("enrich-domain", "enrich", "Enrich sender domain", 300, 180, {
      target: "{{incident.alertSource}}",
      provider: "internal",
    }),
    node("severity-check", "condition", "Critical severity?", 560, 180, {
      left: "{{incident.severity}}",
      operator: "eq",
      right: "critical",
    }),
    node("escalate", "notify", "Escalate to tier 3", 840, 80, {
      channel: "soc-escalation",
      message: "Critical phishing case {{incident.title}} needs immediate triage.",
    }),
    node("queue", "notify", "Queue for review", 840, 280, {
      channel: "soc-queue",
      message: "Phishing case {{incident.title}} queued for the next analyst.",
    }),
  ],
  edges: [
    edge("e1", "trigger", "enrich-domain"),
    edge("e2", "enrich-domain", "severity-check"),
    edge("e3", "severity-check", "escalate", "true"),
    edge("e4", "severity-check", "queue", "false"),
  ],
}

const ransomwareFlow: Playbook = {
  version: 1,
  nodes: [
    node("trigger", "trigger", "Canary alert", 40, 160, { source: "edr" }),
    node("isolate", "notify", "Request host isolation", 300, 80, {
      channel: "edr-actions",
      message: "Isolate {{incident.title}} affected host and preserve memory.",
    }),
    node("snapshot", "transform", "Collect triage facts", 300, 260, {
      set: {
        severity: "{{incident.severity}}",
        playbook: "ransomware-canary",
        requiresApproval: "false",
      },
    }),
    node("await", "delay", "Wait for EDR ack", 580, 160, { seconds: 3 }),
    node("report", "notify", "Post containment summary", 840, 160, {
      channel: "soc-queue",
      message: "Ransomware playbook finished for {{incident.title}}.",
    }),
  ],
  edges: [
    edge("e1", "trigger", "isolate"),
    edge("e2", "trigger", "snapshot"),
    edge("e3", "isolate", "await"),
    edge("e4", "snapshot", "await"),
    edge("e5", "await", "report"),
  ],
}

const bruteForceFlow: Playbook = {
  version: 1,
  nodes: [
    node("trigger", "trigger", "VPN burst", 40, 180, { source: "firewall" }),
    node("threshold", "condition", "More than 50 attempts?", 300, 180, {
      left: "{{variables.attempts}}",
      operator: "gte",
      right: "50",
    }),
    node("block", "notify", "Block source IP", 580, 80, {
      channel: "firewall-actions",
      message: "Block the offending IP for 24 hours.",
    }),
    node("watch", "notify", "Monitor source", 580, 280, {
      channel: "soc-queue",
      message: "Keep monitoring the authentication source.",
    }),
  ],
  edges: [
    edge("e1", "trigger", "threshold"),
    edge("e2", "threshold", "block", "true"),
    edge("e3", "threshold", "watch", "false"),
  ],
}

const executionSteps = (labels: [string, "success" | "failed"][], startedAt: Date) => {
  let offset = 0
  return labels.map(([label, status], index) => {
    const duration = 20 + index * 13
    const started = new Date(startedAt.getTime() + offset)
    offset += duration + 5
    return {
      node_id: `step-${index + 1}`,
      label,
      type: "action",
      status,
      started_at: started.toISOString(),
      finished_at: new Date(started.getTime() + duration).toISOString(),
      duration_ms: duration,
      output: status === "success" ? { ok: true } : { ok: false, reason: "upstream node failed" },
    }
  })
}

async function main() {
  console.log("Seeding SOAR database…")

  await prisma.playbookRun.deleteMany()
  await prisma.taskLog.deleteMany()
  await prisma.task.deleteMany()
  await prisma.ioc.deleteMany()
  await prisma.eventLog.deleteMany()
  await prisma.event.deleteMany()
  await prisma.incident.deleteMany()
  await prisma.templateTask.deleteMany()
  await prisma.template.deleteMany()
  await prisma.alertMapping.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.user.deleteMany()

  const [adminHash, seniorHash, analystHash] = await Promise.all([
    hashPassword(config.seed.adminPassword),
    hashPassword(config.seed.seniorPassword),
    hashPassword(config.seed.analystPassword),
  ])

  const admin = await prisma.user.create({
    data: {
      email: config.seed.adminEmail,
      name: "Avery Cole",
      passwordHash: adminHash,
      role: "super_admin",
      client: config.seed.client,
    },
  })
  const senior = await prisma.user.create({
    data: {
      email: config.seed.seniorEmail,
      name: "Jordan Blake",
      passwordHash: seniorHash,
      role: "senior_analyst",
      client: config.seed.client,
    },
  })
  const analyst = await prisma.user.create({
    data: {
      email: config.seed.analystEmail,
      name: "Pukar Sharma",
      passwordHash: analystHash,
      role: "analyst",
      client: config.seed.client,
    },
  })

  const templates = await Promise.all([
    prisma.template.create({
      data: {
        client: config.seed.client,
        createdBy: senior.id,
        updatedBy: senior.id,
        title: "Phishing triage",
        description: "End-to-end phishing investigation with sender enrichment.",
        incidentdescription:
          "A reported email was flagged as suspicious. Validate headers, links and recipient exposure before closing.",
        prefix: "PHISH",
        tlp: "green",
        severity: "medium",
        attackVector: ["email"],
        alertSource: "Proofpoint",
        type: "email",
        category: "Phishing",
        subcategory: "Credential phishing",
        templateTasks: {
          create: [
            {
              title: "Enrich sender domain and URLs",
              description: "Extract and detonate indicators from the reported email.",
              iocType: "Domain",
              playbook: [phishingFlow as unknown as never],
              automatePlaybooks: true,
            },
            {
              title: "Confirm recipient exposure",
              description: "Check who received the message and whether links were clicked.",
              iocType: "Email",
              playbook: [],
              automatePlaybooks: false,
            },
          ],
        },
      },
    }),
    prisma.template.create({
      data: {
        client: config.seed.client,
        createdBy: admin.id,
        updatedBy: admin.id,
        title: "Ransomware containment",
        description: "Containment-first workflow for ransomware detections.",
        incidentdescription:
          "EDR canary fired on a production file server. Isolate the host, preserve memory and notify the incident commander.",
        prefix: "RANSOM",
        tlp: "red",
        severity: "critical",
        attackVector: ["endpoint"],
        alertSource: "CrowdStrike",
        type: "endpoint",
        category: "Impact",
        subcategory: "Ransomware",
        templateTasks: {
          create: [
            {
              title: "Isolate affected endpoint",
              description: "Request network isolation and preserve volatile evidence.",
              iocType: "Hash",
              playbook: [ransomwareFlow as unknown as never],
              automatePlaybooks: true,
            },
            {
              title: "Identify patient zero",
              description: "Trace execution lineage and lateral movement history.",
              playbook: [],
              automatePlaybooks: false,
            },
          ],
        },
      },
    }),
    prisma.template.create({
      data: {
        client: config.seed.client,
        createdBy: senior.id,
        updatedBy: senior.id,
        title: "Brute force response",
        description: "Threshold and block credential stuffing sources.",
        incidentdescription:
          "A sustained burst of failed authentications was detected from a single source. Validate the threshold and block if needed.",
        prefix: "BRUTE",
        tlp: "amber",
        severity: "high",
        attackVector: ["network"],
        alertSource: "Palo Alto",
        type: "network",
        category: "Initial Access",
        subcategory: "Brute Force",
        templateTasks: {
          create: [
            {
              title: "Block offending source",
              description: "Push a deny rule after confirming the attempt volume.",
              iocType: "IP",
              playbook: [bruteForceFlow as unknown as never],
              automatePlaybooks: true,
            },
          ],
        },
      },
    }),
  ])

  const madeIncidents = await Promise.all([
    prisma.incident.create({
      data: {
        client: config.seed.client,
        createdBy: senior.id,
        updatedBy: analyst.id,
        createdAt: hoursAgo(2),
        title: "Suspicious OAuth consent grant — finance tenant",
        description:
          "A third-party application requested mail.read and offline_access for 14 finance users. The consent was granted from an unmanaged device.",
        alertKey: "M365-AAD-4471",
        status: "open",
        progressStatus: "inProgress",
        attackVector: ["identity", "cloud"],
        alertSource: "Microsoft 365",
        assignee: [senior.id, analyst.id],
        tlp: "red",
        severity: "critical",
        isAlert: true,
        type: "identity",
        category: "Credential Access",
        subcategory: "OAuth abuse",
        emailRecipients: ["soc@acme.example"],
        mergedCases: [],
        templateId: templates[0].id,
        tasks: {
          create: [
            {
              client: config.seed.client,
              createdBy: senior.id,
              updatedBy: senior.id,
              title: "Revoke consent and tokens",
              description: "Revoke the OAuth grant, invalidate refresh tokens and reset MFA for affected users.",
              playbook: [phishingFlow as unknown as never],
              automatePlaybooks: true,
              assignee: [analyst.id],
              soarStatus: "running",
            },
            {
              client: config.seed.client,
              createdBy: senior.id,
              updatedBy: senior.id,
              title: "Scope mailbox access",
              description: "Pull Graph audit records for the app registration over the last 30 days.",
              playbook: [],
              assignee: [senior.id],
            },
          ],
        },
        iocs: {
          create: [
            {
              client: config.seed.client,
              createdBy: senior.id,
              updatedBy: senior.id,
              title: "Consent app client id",
              description: "Malicious multi-tenant application registration.",
              iocType: "Hash",
              value: ["5f4c2ab1-oauth-consent-app"],
              isIoc: true,
              hasBeenSigned: false,
              tags: ["oauth", "azure"],
            },
            {
              client: config.seed.client,
              createdBy: senior.id,
              updatedBy: senior.id,
              title: "C2 domain",
              description: "Token refresh endpoint used by the app.",
              iocType: "Domain",
              value: ["auth-sync-portal.example"],
              isIoc: true,
              hasBeenSigned: true,
              tags: ["c2"],
            },
          ],
        },
      },
      include: { tasks: true },
    }),
    prisma.incident.create({
      data: {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: senior.id,
        createdAt: hoursAgo(9),
        title: "Brute force against VPN perimeter",
        description:
          "61 failed VPN logins from 3 ASNs in 8 minutes targeting the networking team. One attempt succeeded for a disabled account.",
        alertKey: "PAN-VPN-889",
        status: "open",
        progressStatus: "assigned",
        attackVector: ["network"],
        alertSource: "Palo Alto",
        assignee: [analyst.id],
        tlp: "amber",
        severity: "high",
        isAlert: true,
        type: "network",
        category: "Initial Access",
        subcategory: "Brute Force",
        emailRecipients: [],
        mergedCases: [],
        tasks: {
          create: [
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Block source ranges",
              description: "Apply deny rules for the three offending ASNs and monitor retries.",
              playbook: [bruteForceFlow as unknown as never],
              automatePlaybooks: true,
              assignee: [analyst.id],
              soarStatus: "success",
            },
          ],
        },
        iocs: {
          create: [
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Offending source IP",
              description: "Primary source of failed VPN authentications.",
              iocType: "IP",
              value: ["203.0.113.77"],
              isIoc: true,
              hasBeenSigned: true,
              tags: ["vpn", "bruteforce"],
            },
          ],
        },
      },
      include: { tasks: true },
    }),
    prisma.incident.create({
      data: {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: analyst.id,
        createdAt: hoursAgo(26),
        title: "Phishing campaign impersonating payroll",
        description:
          "Three employees reported an email asking them to re-authenticate to the payroll portal. The landing page mimics SSO.",
        alertKey: "PP-PHISH-2210",
        status: "open",
        progressStatus: "pending",
        attackVector: ["email"],
        alertSource: "Proofpoint",
        assignee: [analyst.id],
        tlp: "green",
        severity: "medium",
        isAlert: true,
        type: "email",
        category: "Phishing",
        subcategory: "Credential phishing",
        emailRecipients: ["hr@acme.example"],
        mergedCases: [],
        tasks: {
          create: [
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Detonate sender and URLs",
              description: "Run the phishing playbook against the reported message.",
              playbook: [phishingFlow as unknown as never],
              automatePlaybooks: true,
              assignee: [analyst.id],
              soarStatus: "notExecuted",
            },
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Purge matching messages",
              description: "Search all mailboxes for the campaign subject and purge delivered copies.",
              playbook: [],
              assignee: [],
            },
          ],
        },
        iocs: {
          create: [
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Credential harvesting URL",
              description: "Payroll SSO lookalike landing page.",
              iocType: "Domain",
              value: ["payroll-sso-login.example"],
              isIoc: true,
              hasBeenSigned: false,
              tags: ["phishing", "credential"],
            },
          ],
        },
      },
      include: { tasks: true },
    }),
    prisma.incident.create({
      data: {
        client: config.seed.client,
        createdBy: admin.id,
        updatedBy: admin.id,
        createdAt: hoursAgo(4),
        title: "Ransomware canary triggered on file server",
        description:
          "A canary file on FS-03 was modified by a process signed with an unknown publisher. No encryption telemetry yet.",
        alertKey: "CS-CANARY-0091",
        status: "open",
        progressStatus: "onHold",
        attackVector: ["endpoint", "malware"],
        alertSource: "CrowdStrike",
        assignee: [admin.id, senior.id],
        tlp: "red",
        severity: "critical",
        isAlert: true,
        type: "endpoint",
        category: "Impact",
        subcategory: "Ransomware",
        emailRecipients: ["ic@acme.example"],
        mergedCases: [],
        tasks: {
          create: [
            {
              client: config.seed.client,
              createdBy: admin.id,
              updatedBy: admin.id,
              title: "Contain host FS-03",
              description: "Isolate the file server and capture a memory image for forensics.",
              playbook: [ransomwareFlow as unknown as never],
              automatePlaybooks: true,
              assignee: [admin.id],
              soarStatus: "failed",
            },
            {
              client: config.seed.client,
              createdBy: admin.id,
              updatedBy: admin.id,
              title: "Scan backups",
              description: "Verify immutability of the last 7 daily backups.",
              playbook: [],
              assignee: [senior.id],
            },
          ],
        },
        iocs: {
          create: [
            {
              client: config.seed.client,
              createdBy: admin.id,
              updatedBy: admin.id,
              title: "Unknown signed binary",
              description: "Executable that touched the canary file.",
              iocType: "Hash",
              value: ["e3b0c44298fc1c149afbf4c8996fb924"],
              isIoc: true,
              hasBeenSigned: false,
              tags: ["ransomware", "canary"],
            },
          ],
        },
      },
      include: { tasks: true },
    }),
    prisma.incident.create({
      data: {
        client: config.seed.client,
        createdBy: senior.id,
        updatedBy: senior.id,
        createdAt: daysAgo(3),
        title: "Impossible travel sign-in for executive",
        description:
          "A sign-in from Singapore was followed by a sign-in from New York 11 minutes later. Both used managed devices.",
        alertKey: "OKTA-IT-5512",
        status: "closed",
        progressStatus: "resolved",
        attackVector: ["identity"],
        alertSource: "Okta",
        assignee: [senior.id],
        tlp: "amber",
        severity: "low",
        isAlert: true,
        closeReason: "benign",
        closeNote: "Confirmed VPN egress in Singapore for the executive assistant. No compromise.",
        closedAt: daysAgo(2),
        closedBy: senior.id,
        type: "identity",
        category: "Initial Access",
        subcategory: "Valid accounts",
        emailRecipients: [],
        mergedCases: [],
      },
    }),
    prisma.incident.create({
      data: {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: analyst.id,
        createdAt: hoursAgo(14),
        title: "Data exfiltration to unknown MEGA share",
        description:
          "Zscaler flagged 4.2 GB uploaded to a personal MEGA account from a finance workstation after hours.",
        alertKey: "ZSC-EXFIL-304",
        status: "open",
        progressStatus: "inProgress",
        attackVector: ["network", "data"],
        alertSource: "Zscaler",
        assignee: [analyst.id, senior.id],
        tlp: "amber",
        severity: "high",
        isAlert: true,
        type: "network",
        category: "Exfiltration",
        subcategory: "Web service",
        emailRecipients: ["finance-lead@acme.example"],
        mergedCases: [],
        tasks: {
          create: [
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Pull proxy upload logs",
              description: "Export 24 hours of upload telemetry for the workstation.",
              playbook: [],
              assignee: [analyst.id],
            },
          ],
        },
        iocs: {
          create: [
            {
              client: config.seed.client,
              createdBy: analyst.id,
              updatedBy: analyst.id,
              title: "Exfil destination",
              description: "Personal cloud storage endpoint.",
              iocType: "Domain",
              value: ["mega.nz"],
              isIoc: false,
              hasBeenSigned: true,
              tags: ["exfiltration"],
            },
          ],
        },
      },
      include: { tasks: true },
    }),
  ])

  const mainTask = madeIncidents[0].tasks[0]
  const bruteTask = madeIncidents[1].tasks[0]
  const ransomTask = madeIncidents[3].tasks[0]

  await prisma.taskLog.createMany({
    data: [
      {
        createdBy: senior.id,
        updatedBy: senior.id,
        client: config.seed.client,
        title: "Scoping started",
        description: "Pulled the app registration and consent audit records. 14 users affected.",
        taskid: mainTask.id,
        createdAt: hoursAgo(1),
      },
      {
        createdBy: analyst.id,
        updatedBy: analyst.id,
        client: config.seed.client,
        title: "Playbook run success",
        description: "Block source ranges completed successfully in 284ms.",
        status: "closed",
        taskid: bruteTask.id,
        createdAt: hoursAgo(8),
      },
      {
        createdBy: admin.id,
        updatedBy: admin.id,
        client: config.seed.client,
        title: "Playbook run failed",
        description: "Flow engine timed out waiting for EDR acknowledgement.",
        taskid: ransomTask.id,
        createdAt: hoursAgo(3),
      },
    ],
  })

  await prisma.playbookRun.createMany({
    data: [
      {
        createdBy: analyst.id,
        client: config.seed.client,
        incidentId: madeIncidents[1].id,
        taskId: bruteTask.id,
        status: "success",
        startedAt: hoursAgo(8),
        finishedAt: hoursAgo(8),
        durationMs: 284,
        steps: executionSteps(
          [
            ["VPN burst", "success"],
            ["More than 50 attempts?", "success"],
            ["Block source IP", "success"],
          ],
          hoursAgo(8)
        ) as unknown as never,
      },
      {
        createdBy: admin.id,
        client: config.seed.client,
        incidentId: madeIncidents[3].id,
        taskId: ransomTask.id,
        status: "failed",
        startedAt: hoursAgo(3),
        finishedAt: hoursAgo(3),
        durationMs: 3021,
        error: "Timed out waiting for EDR acknowledgement",
        steps: executionSteps(
          [
            ["Canary alert", "success"],
            ["Request host isolation", "success"],
            ["Wait for EDR ack", "failed"],
          ],
          hoursAgo(3)
        ) as unknown as never,
      },
      {
        createdBy: senior.id,
        client: config.seed.client,
        incidentId: madeIncidents[0].id,
        taskId: mainTask.id,
        status: "running",
        startedAt: hoursAgo(1),
        steps: executionSteps(
          [
            ["Phishing alert", "success"],
            ["Enrich sender domain", "success"],
          ],
          hoursAgo(1)
        ) as unknown as never,
      },
    ],
  })

  await prisma.event.createMany({
    data: [
      {
        client: config.seed.client,
        createdBy: senior.id,
        updatedBy: senior.id,
        title: "M365 OAuth consent grant",
        description: "Consent granted to unverified app for mail.read.",
        eventType: "oauth_consent",
        eventCategory: "identity",
        eventSubType: "consent",
        eventTime: hoursAgo(2),
        triageStatus: "ESCALATED",
        assignee: [senior.id],
        incidentId: madeIncidents[0].id,
      },
      {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: analyst.id,
        title: "VPN auth burst",
        description: "61 failed authentications in 8 minutes.",
        eventType: "auth_failure",
        eventCategory: "network",
        eventSubType: "vpn",
        eventTime: hoursAgo(9),
        triageStatus: "IN_PROGRESS",
        assignee: [analyst.id],
        incidentId: madeIncidents[1].id,
      },
      {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: analyst.id,
        title: "Reported payroll phishing",
        description: "Employee report of credential phishing email.",
        eventType: "phishing_report",
        eventCategory: "email",
        eventSubType: "user_report",
        eventTime: hoursAgo(27),
        triageStatus: "NEW",
        assignee: [],
      },
      {
        client: config.seed.client,
        createdBy: admin.id,
        updatedBy: admin.id,
        title: "EDR canary modification",
        description: "Canary file modified by unsigned process.",
        eventType: "file_integrity",
        eventCategory: "endpoint",
        eventSubType: "canary",
        eventTime: hoursAgo(4),
        triageStatus: "UNDER_INVESTIGATION",
        assignee: [admin.id],
        incidentId: madeIncidents[3].id,
      },
      {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: analyst.id,
        title: "Large upload to MEGA",
        description: "4.2 GB uploaded to personal cloud storage.",
        eventType: "data_transfer",
        eventCategory: "network",
        eventSubType: "upload",
        eventTime: hoursAgo(14),
        triageStatus: "ACKNOWLEDGED",
        assignee: [analyst.id],
        incidentId: madeIncidents[5].id,
      },
    ],
  })

  await prisma.alertMapping.createMany({
    data: [
      {
        client: config.seed.client,
        createdBy: admin.id,
        updatedBy: admin.id,
        title: "OAuth consent → identity incident",
        status: "enabled",
        source_index: "m365-audit-*",
        identifier: "oauth_consent",
        type: "tag",
        isDefault: true,
        primary_tag: "severity",
        primary_value: "critical",
        secondary_tag: "category",
        secondary_value: "Credential Access",
        tertiary_tag: "type",
        tertiary_value: "identity",
        quaternary_tag: null,
        quaternary_value: null,
      },
      {
        client: config.seed.client,
        createdBy: senior.id,
        updatedBy: senior.id,
        title: "EDR canary → ransomware incident",
        status: "enabled",
        source_index: "crowdstrike-events-*",
        identifier: "file_integrity",
        type: "query",
        query: { field: "event.subtype", operator: "equals", value: "canary" },
        isDefault: false,
        primary_tag: "severity",
        primary_value: "critical",
        secondary_tag: "category",
        secondary_value: "Impact",
        tertiary_tag: null,
        tertiary_value: null,
        quaternary_tag: null,
        quaternary_value: null,
      },
      {
        client: config.seed.client,
        createdBy: analyst.id,
        updatedBy: analyst.id,
        title: "Phishing reports → email incident",
        status: "disabled",
        source_index: "proofpoint-*",
        identifier: "phishing_report",
        type: "tag",
        isDefault: false,
        primary_tag: "severity",
        primary_value: "medium",
        secondary_tag: "category",
        secondary_value: "Phishing",
        tertiary_tag: null,
        tertiary_value: null,
        quaternary_tag: null,
        quaternary_value: null,
      },
    ],
  })

  await prisma.auditLog.createMany({
    data: [
      {
        createdBy: senior.id,
        client: config.seed.client,
        parentId: madeIncidents[0].id,
        mainId: madeIncidents[0].id,
        title: `Incident created: ${madeIncidents[0].title}`,
        description: "Created from template “Phishing triage”",
        historyTitle: "Incident created",
        historyType: "incident",
        historyAction: "incident.created",
        historySeverity: "critical",
      },
      {
        createdBy: analyst.id,
        client: config.seed.client,
        parentId: madeIncidents[1].id,
        mainId: bruteTask.id,
        title: "Playbook success",
        description: "Block source IP completed in 284ms",
        historyTitle: "Playbook success",
        historyType: "playbook",
        historyAction: "playbook.success",
        historySeverity: "low",
      },
      {
        createdBy: admin.id,
        client: config.seed.client,
        parentId: madeIncidents[3].id,
        mainId: ransomTask.id,
        title: "Playbook failed",
        description: "Timed out waiting for EDR acknowledgement",
        historyTitle: "Playbook failed",
        historyType: "playbook",
        historyAction: "playbook.failed",
        historySeverity: "high",
      },
    ],
  })

  const counts = {
    users: await prisma.user.count(),
    incidents: await prisma.incident.count(),
    tasks: await prisma.task.count(),
    iocs: await prisma.ioc.count(),
    events: await prisma.event.count(),
    templates: await prisma.template.count(),
    alertMappings: await prisma.alertMapping.count(),
  }
  console.log("Seeded:", counts)
  console.log(`Login with ${config.seed.adminEmail} / ${config.seed.adminPassword}`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
