/**
 * Optional email delivery adapter powered by Resend REST API when
 * `RESEND_API_KEY` and `EMAIL_FROM` are configured. Never leaks raw tokens in
 * production API responses.
 */
export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; provider: "resend" | "none" }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (apiKey && from) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      return { delivered: res.ok, provider: "resend" };
    } catch {
      return { delivered: false, provider: "resend" };
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[KinWeave Dev Email] To: ${params.to} | Subject: ${params.subject}\n${params.text}`
    );
  }
  return { delivered: false, provider: "none" };
}
