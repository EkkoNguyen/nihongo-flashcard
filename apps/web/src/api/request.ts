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
        ? "Could not connect to the server. Check the API."
        : "Không kết nối được máy chủ. Hãy kiểm tra API.",
    );
  }
  if (!response.ok) {
    const authError =
      path === "/api/auth/sign-up/email" && response.status === 422
        ? ((await response.json().catch(() => null)) as {
            code?: unknown;
          } | null)
        : null;
    throw Object.assign(
      new Error(
        authError?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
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
              : "Không thể hoàn thành thao tác. Vui lòng thử lại.",
      ),
      { status: response.status },
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
