export const baseUrl =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const en =
    typeof document !== "undefined" && document.documentElement.lang === "en";
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      en
        ? "Could not connect. Check your connection and try again."
        : "Chưa kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.",
    );
  }
  if (!response.ok) {
    // A delayed response can belong to an older login. Recheck the active
    // session before locking the workspace. Exclude failed sign-in attempts.
    if (
      response.status === 401 &&
      !path.startsWith("/api/auth/") &&
      typeof window !== "undefined"
    )
      window.dispatchEvent(new Event("session-check"));
    const authError =
      path === "/api/auth/sign-in/email" ||
      path === "/api/auth/sign-up/email" ||
      path.startsWith("/api/activation/") ||
      path === "/api/study/guest-transfer"
        ? ((await response.json().catch(() => null)) as {
            code?: string;
            error?: string;
            retryAt?: string;
          } | null)
        : null;
    const activationError =
      authError?.code ??
      authError?.error ??
      ([502, 503, 504].includes(response.status)
        ? "SERVICE_UNAVAILABLE"
        : undefined);
    const messages: Record<string, [string, string]> = {
      SERVICE_UNAVAILABLE: [
        "Máy chủ tạm thời chưa sẵn sàng. Hãy thử lại sau ít phút.",
        "The server is temporarily unavailable. Try again in a moment.",
      ],
      EMAIL_NOT_VERIFIED: [
        "Tài khoản cũ chưa kích hoạt. Kiểm tra hộp thư hoặc liên hệ hỗ trợ.",
        "Legacy account pending activation. Check your inbox or contact support.",
      ],
      ACCOUNT_CHANGED: [
        "Tài khoản đã thay đổi. Hãy tải lại trang.",
        "Your account changed. Reload the page.",
      ],
      TRANSFER_BUSY: [
        "Tiến độ đang được liên kết ở tab khác. Hãy thử lại.",
        "Another tab is linking progress. Please retry.",
      ],
      MAIL_UNAVAILABLE: [
        "Chưa thể gửi email kích hoạt. Hãy thử lại sau.",
        "Activation email is unavailable. Try again later.",
      ],
      INVALID_PROOF: [
        "Mã hoặc liên kết không hợp lệ hoặc đã hết hạn.",
        "This code or link is invalid or expired.",
      ],
      INACTIVE: [
        "Yêu cầu đã kết thúc. Hãy đăng nhập hoặc đăng ký lại.",
        "This request has ended. Sign in or start again.",
      ],
      INVALID_GUEST_PROGRESS: [
        "Bộ thẻ đã thay đổi. Hãy kiểm tra lại phiên khách.",
        "Your deck has changed. Check your guest session.",
      ],
      IMPORT_FAILED: [
        "Tài khoản đã kích hoạt nhưng chưa chuyển được tiến độ. Dữ liệu khách vẫn còn trên thiết bị.",
        "Account activated, but progress could not be transferred. Your guest data is still on this device.",
      ],
      SIGN_IN_REQUIRED: [
        "Tài khoản đã kích hoạt. Hãy đăng nhập.",
        "Account activated. Please sign in.",
      ],
      RATE_LIMITED: [
        "Bạn gửi yêu cầu quá nhanh. Hãy thử lại sau.",
        "Too many requests. Please try again later.",
      ],
    };
    const requestId = response.headers.get("x-request-id");
    const reference =
      response.status >= 500 && requestId && /^[a-f0-9-]{36}$/i.test(requestId)
        ? ` (${en ? "Reference" : "Mã hỗ trợ"} ${requestId})`
        : "";
    throw Object.assign(
      new Error(
        (activationError && Object.hasOwn(messages, activationError)
          ? messages[activationError][en ? 1 : 0]
          : authError?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
            ? en
              ? "This email already has an account. Sign in or reset your password."
              : "Email này đã có tài khoản. Hãy đăng nhập hoặc đặt lại mật khẩu."
            : response.status === 401
              ? path.startsWith("/api/auth/sign-in")
                ? en
                  ? "Incorrect email or password."
                  : "Email hoặc mật khẩu chưa đúng."
                : en
                  ? "Your session has expired. Please sign in again."
                  : "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại."
              : en
                ? "Could not complete the action. Please try again."
                : "Không thể hoàn thành thao tác. Vui lòng thử lại.") +
          reference,
      ),
      {
        status: response.status,
        requestId,
        code: activationError,
        retryAt: authError?.retryAt,
      },
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
