type AuthEmailKind = "verify" | "reset";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function authEmail(kind: AuthEmailKind, url: string, code?: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
    throw new Error("Invalid email link");
  const verify = kind === "verify";
  const subject = code
    ? "Kích hoạt tài khoản Oboe Journey"
    : verify
      ? "Xác minh email Oboe Journey"
      : "Đặt lại mật khẩu Oboe Journey";
  const title = code
    ? "Kích hoạt tài khoản"
    : verify
      ? "Xác minh địa chỉ email"
      : "Đặt lại mật khẩu";
  const description = code
    ? `Mã kích hoạt của bạn là ${code}. Mã có hiệu lực trong 10 phút. Bạn cũng có thể mở liên kết bên dưới trong trình duyệt đăng ký trong vòng 24 giờ. Không chia sẻ mã hoặc liên kết này.`
    : verify
      ? "Chào mừng bạn đến với Oboe Journey! Hãy xác minh địa chỉ email để hoàn tất thiết lập tài khoản và tiếp tục hành trình học tiếng Nhật."
      : "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Oboe Journey của bạn. Nhấn nút bên dưới để chọn mật khẩu mới.";
  const action = code
    ? "Kích hoạt tài khoản"
    : verify
      ? "Xác minh email"
      : "Đặt lại mật khẩu";
  const safety = verify
    ? "Nếu bạn không tạo tài khoản Oboe Journey, bạn có thể bỏ qua email này."
    : "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này. Mật khẩu hiện tại của bạn sẽ không thay đổi.";
  const text = `${title}\n\n${description}\n\n${action}: ${url}\n\n${safety}\n\nOboe Journey`;
  const link = escapeHtml(url);
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="margin:0;padding:0;background:#f2f7ff;color:#14233d;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(description)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f7ff"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px"><tr><td style="padding:0 4px 20px;font-size:20px;font-weight:700;color:#1558d6;letter-spacing:-0.4px">Oboe Journey <span style="color:#12afa2">●</span></td></tr><tr><td style="background:#ffffff;border:1px solid #dce8f8;border-radius:16px;padding:32px 28px"><div style="font-size:12px;font-weight:700;letter-spacing:1px;color:#1558d6;text-transform:uppercase">Tài khoản của bạn</div><h1 style="margin:12px 0 16px;color:#14233d;font-size:26px;line-height:1.3">${title}</h1><p style="margin:0 0 24px;font-size:16px;line-height:1.65;color:#31435e">${escapeHtml(description)}</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#1558d6" style="border-radius:10px"><a href="${link}" style="display:inline-block;padding:15px 24px;font-size:16px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none">${action}</a></td></tr></table><p style="margin:26px 0 8px;color:#52647d;font-size:14px;line-height:1.6">Nếu nút không hoạt động, sao chép liên kết sau vào trình duyệt:</p><p style="margin:0;color:#1558d6;font-size:13px;line-height:1.6;overflow-wrap:anywhere;word-break:break-all"><a href="${link}" style="color:#1558d6">${link}</a></p><div style="margin-top:28px;padding:16px;background:#f2f7ff;border-left:3px solid #12afa2;border-radius:6px;color:#31435e;font-size:14px;line-height:1.6">${escapeHtml(safety)}</div></td></tr><tr><td style="padding:20px 4px;color:#687b95;font-size:13px;line-height:1.6">Oboe Journey · Mỗi ngày một chút, tiến bộ thật nhiều.<br>Đây là email tự động từ tài khoản của bạn.</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}
