function truncate(value, maxLength = 1024) {
  if (!value) {
    return value;
  }

  return value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value;
}

export async function notifyAccessRequest(webhookUrl, { id, name, email, reason, adminUrl }) {
  if (!webhookUrl) {
    return;
  }

  const fields = [
    { name: "Name", value: truncate(name) || "—", inline: true },
    { name: "Email", value: truncate(email) || "—", inline: true },
  ];

  if (reason) {
    fields.push({ name: "Reason", value: truncate(reason) });
  }

  if (adminUrl) {
    fields.push({ name: "Admin Panel", value: adminUrl });
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      embeds: [
        {
          title: "New Access Request",
          description: `Request #${id} is waiting for review.`,
          color: 0x5865f2,
          fields,
          timestamp: new Date().toISOString(),
        },
      ],
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Discord webhook failed (${response.status}): ${body.slice(0, 200)}`);
  }
}
