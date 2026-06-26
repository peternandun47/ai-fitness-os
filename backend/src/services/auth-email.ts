export interface SendMagicLinkInput {
  to: string;
  verifyUrl: string;
}

export interface SendMagicLinkResult {
  delivered: boolean;
  devLink?: string;
}

export async function sendMagicLinkEmail(input: SendMagicLinkInput): Promise<SendMagicLinkResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  const subject = 'Sign in to Apex';
  const text = [
    'Use this link to sign in to Apex. It expires in 15 minutes.',
    '',
    input.verifyUrl,
    '',
    'If you did not request this, you can ignore this email.',
  ].join('\n');

  if (!apiKey || !from) {
    console.info('[auth] Magic link (email not configured — set RESEND_API_KEY and EMAIL_FROM):');
    console.info(`  To: ${input.to}`);
    console.info(`  ${input.verifyUrl}`);
    return { delivered: false, devLink: input.verifyUrl };
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject,
      text,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`[auth] Resend failed (${res.status}): ${body}`);
    console.info(`[auth] Magic link fallback: ${input.verifyUrl}`);
    return { delivered: false, devLink: input.verifyUrl };
  }

  return { delivered: true };
}
