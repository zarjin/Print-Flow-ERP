interface EmailLayoutData {
  preheader?: string;
  title: string;
  greeting: string;
  message: string;
  content: string;
  footerNote?: string;
}

export function emailLayout(data: EmailLayoutData) {
  return `
<!doctype html>
<html>
  <body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#1e293b;">
    ${data.preheader ? `<div style="display:none;max-height:0;overflow:hidden;">${data.preheader}</div>` : ""}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;padding:40px;">
            <tr>
              <td>
                <h1 style="margin:0 0 20px;font-size:24px;">${data.title}</h1>
                <p style="margin:0 0 16px;">Hello ${data.greeting},</p>
                <p style="margin:0 0 16px;line-height:1.7;">${data.message}</p>
                ${data.content}
                ${data.footerNote ? `<p style="margin:24px 0 0;font-size:12px;color:#64748b;">${data.footerNote}</p>` : ""}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
  `.trim();
}
