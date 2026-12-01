import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ArrowRight, MessageCircle } from "lucide-react";
import { getWorkspaceViewer } from "@/features/workspace/data";
import { createClient } from "@/lib/supabase/server";
import { isChatEnabled } from "@/features/chat/config";

export const dynamic = "force-dynamic";

export default async function ConversationsPage() {
  const viewer = await getWorkspaceViewer();
  if (!viewer) redirect("/login");
  if (!isChatEnabled()) {
    return (
      <main id="main-content" className="workspace-main">
        <div style={{ marginBottom: "14px" }}>

        </div>
        <h1>Trao đổi</h1>
        <section className="workspace-empty">
          <MessageCircle size={28} />
          <h2>Trao đổi chưa được mở</h2>
          <p>Bạn vẫn có thể xem hồ sơ và hoạt động trong workspace.</p>
        </section>
      </main>
    );
  }
  if (viewer.profile.role !== "pt" && viewer.profile.role !== "trainee") redirect("/workspace");
  const supabase = await createClient();
  const isPt = viewer.profile.role === "pt";
  const query = supabase
    .from("trainee_profiles")
    .select("id, display_name")
    .not("profile_id", "is", null)
    .neq("status", "archived");
  const [{ data, error }, pendingResult] = await Promise.all([
    isPt ? query.eq("assigned_pt_id", viewer.user.id) : query.eq("profile_id", viewer.user.id),
    isPt
      ? supabase
          .from("trainee_profiles")
          .select("id, display_name")
          .is("profile_id", null)
          .neq("status", "archived")
          .eq("assigned_pt_id", viewer.user.id)
          .order("display_name")
      : Promise.resolve({ data: [], error: null }),
  ]);
  const pendingTrainees = pendingResult.data ?? [];
  if (!error && !isPt && data?.length === 1) {
    redirect(`/workspace/chat/${data[0].id}`);
  }

  return (
    <main id="main-content" className="workspace-main">
      <div style={{ marginBottom: "14px" }}>

      </div>

      <header className="coaching-page-header">
        <div>
          <h1>{viewer.profile.role === "pt" ? "Trao đổi với học viên" : "Trao đổi với PT"}</h1>
        </div>
        {data && (
          <span className="workspace-badge is-verified">
            <MessageCircle size={14} /> {data.length} cuộc trò chuyện
          </span>
        )}
      </header>

      {error ? (
        <p role="alert" className="workspace-alert is-error">Chưa tải được danh sách. Hãy thử lại.</p>
      ) : data?.length ? (
        <div className="fs-chat-directory">
          {data.map((trainee) => {
            const initials = trainee.display_name
              .trim()
              .split(/\s+/)
              .slice(-2)
              .map((p) => p[0])
              .join("")
              .toUpperCase();
            return (
              <Link key={trainee.id} href={`/workspace/chat/${trainee.id}`} prefetch={true} className="fs-chat-card">
                <span className="workspace-avatar">{initials}</span>
                <div className="fs-chat-card-meta">
                  <strong>{trainee.display_name}</strong>
                  <span>Mở cuộc trò chuyện</span>
                </div>
                <ArrowRight size={17} style={{ color: "var(--color-text-secondary)" }} />
              </Link>
            );
          })}
        </div>
      ) : (
        <section className="workspace-empty compact">
          <MessageCircle size={28} />
          <h3>Chưa có hội thoại nào</h3>
          <p>
            {viewer.profile.role === "pt"
              ? "Hoàn tất gửi lời mời kết nối tài khoản trong hồ sơ trước khi trao đổi."
              : "Tài khoản chưa liên kết với huấn luyện viên nào để bắt đầu trao đổi."}
          </p>
          <Link href="/workspace" className="fs-pill-link is-brand">
            {viewer.profile.role === "pt" ? "Mở danh sách học viên" : "Về trang Hôm nay"}
          </Link>
        </section>
      )}

      {isPt && pendingTrainees.length > 0 && (
        <section className="fs-card-muted" style={{ marginTop: "24px" }} aria-labelledby="chat-pending-trainees">
          <h2 id="chat-pending-trainees" style={{ margin: "0 0 12px", fontSize: "17px" }}>
            Chờ học viên kích hoạt tài khoản ({pendingTrainees.length})
          </h2>
          <div className="fs-chat-directory">
            {pendingTrainees.map((trainee) => (
              <Link key={trainee.id} href={`/workspace/trainees/${trainee.id}`} prefetch={true} className="fs-chat-card">
                <span className="workspace-avatar">{trainee.display_name.trim().charAt(0).toUpperCase()}</span>
                <div className="fs-chat-card-meta">
                  <strong>{trainee.display_name}</strong>
                  <span>Mở hồ sơ để gửi hoặc cấp lại link mời</span>
                </div>
                <ArrowRight size={17} style={{ color: "var(--color-text-secondary)" }} />
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
