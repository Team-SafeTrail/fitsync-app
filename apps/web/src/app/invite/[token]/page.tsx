import type { Metadata } from "next";
import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import InvitationAcceptForm from "@/components/workspace/InvitationAcceptForm";
import { signOutForInvitation } from "@/app/auth/actions";
import { hashInvitationToken, isInvitationToken } from "@/features/invitations/token";
import { getWorkspaceViewer } from "@/features/workspace/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Chấp nhận lời mời | FitSync",
  robots: { index: false, follow: false },
};

export default async function InvitationPage({ params: route }: { params: Promise<{ token: string }> }) {
  const params = await route;
  const rawToken = params.token;
  let invitation: { display_name: string; email: string; expires_at: string } | undefined;

  if (isInvitationToken(rawToken)) {
    const supabase = (await createClient());
    const { data } = await supabase.rpc("get_invitation_preview", {
      invite_token_hash: hashInvitationToken(rawToken),
    });
    invitation = data?.[0];
  }

  if (!invitation) {
    return (
      <AuthShell eyebrow="LỜI MỜI KHÔNG CÒN HIỆU LỰC" title="Yêu cầu PT gửi liên kết mới." description="Liên kết có thể đã hết hạn, đã được dùng hoặc không hợp lệ.">
        <p className="auth-alert is-error" role="alert">Không có dữ liệu học viên nào được mở từ liên kết này.</p>
        <Link className="auth-submit" href="/login">Đến trang đăng nhập</Link>
      </AuthShell>
    );
  }

  const viewer = await getWorkspaceViewer();
  const hasConflictingSession = Boolean(
    viewer &&
      (viewer.profile.role !== "trainee" ||
        (viewer.user.email ?? "").toLowerCase() !== invitation.email.toLowerCase()),
  );

  return (
    <AuthShell eyebrow="LỜI MỜI HỌC VIÊN" title={`Chào ${invitation.display_name}.`} description="Tạo mật khẩu để kết nối với PT và xem các kết quả đã xác minh của riêng bạn.">
      {hasConflictingSession && viewer && (
        <div className="auth-alert is-error" role="alert" style={{ display: "grid", gap: "10px", marginBottom: "16px" }}>
          <span>
            Trình duyệt đang đăng nhập bằng tài khoản <strong>{viewer.profile.display_name}</strong>
            {viewer.user.email ? ` (${viewer.user.email})` : ""}. Hãy đăng xuất phiên hiện tại hoặc mở liên kết ở tab ẩn danh trước khi kích hoạt cho {invitation.email}.
          </span>
          <form action={signOutForInvitation.bind(null, rawToken)}>
            <button type="submit" className="workspace-button workspace-button-secondary">
              Đăng xuất phiên hiện tại
            </button>
          </form>
        </div>
      )}
      <InvitationAcceptForm rawToken={rawToken} email={invitation.email} />
    </AuthShell>
  );
}
