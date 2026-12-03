"use client";
import { useEffect, useState } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { sendChatMessage } from "@/features/chat/actions";
import { initialChatState } from "@/features/chat/action-state";
import type { ChatState } from "@/features/chat/action-state";
import SubmitButton from "./SubmitButton";
import { usePreservedForm } from "./PreservedForm";

export default function ChatComposer({ traineeId, refreshAutomatically }: { traineeId: string; refreshAutomatically: boolean }) {
  const router = useRouter();
  const { onReset } = usePreservedForm();
  const [state, action] = useActionState(async (previous: ChatState, form: FormData): Promise<ChatState> => {
    try {
      const result = await sendChatMessage(traineeId, previous, form);
      if(result.status === "success" && result.nonce === form.get("clientMessageId")) {
        setBody(""); setNonce(crypto.randomUUID());
        // Acknowledged send from a historical cursor opens the latest persisted
        // thread. A document navigation cannot be overwritten by an older RSC.
        if(new URL(window.location.href).searchParams.has("before"))window.location.assign(`/workspace/chat/${traineeId}`);
      }
      return result;
    }
    catch { return {status:"error",notice:"Kết nối bị gián đoạn. Tin đang soạn vẫn ở đây; thử gửi lại khi mạng ổn định."}; }
  }, initialChatState);
  const [body, setBody] = useState("");
  const [nonce, setNonce] = useState("");
  useEffect(() => setNonce(crypto.randomUUID()), []);
  useEffect(() => {
    if (!refreshAutomatically) return;
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = setInterval(refresh, 5000);
    window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [refreshAutomatically, router]);
  return <div className="chat-composer">
    <form action={action} onReset={onReset}>
      <ComposerFields
        body={body}
        nonce={nonce}
        state={state}
        setBody={setBody}
        renewNonce={() => setNonce(crypto.randomUUID())}
        onRefresh={() => router.refresh()}
      />
    </form>
  </div>;
}

function ComposerFields({body, nonce, state, setBody, renewNonce, onRefresh}: {
  body: string; nonce: string; state: ChatState; setBody: (value:string) => void; renewNonce: () => void; onRefresh: () => void;
}) {
  const {pending} = useFormStatus();
  return <fieldset disabled={pending || !nonce}>
    <input type="hidden" name="clientMessageId" value={nonce} />
    <label htmlFor="chat-message">Tin nhắn</label>
    <textarea id="chat-message" name="body" value={body} onChange={event => setBody(event.target.value)} maxLength={4000} required rows={3} />
    {state.notice && <p role={state.status === "error" ? "alert" : "status"}>{state.notice}</p>}
    {state.conflict && <button type="button" className="workspace-button workspace-button-secondary" onClick={renewNonce}>Bắt đầu lượt gửi mới</button>}
    <div className="chat-composer-actions">
      <button type="button" className="fs-pill-link" onClick={onRefresh}>Cập nhật cuộc trò chuyện</button>
      <SubmitButton idle="Gửi tin nhắn" pending="Đang gửi…" />
    </div>
  </fieldset>;
}
