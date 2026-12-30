"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRight, Headphones, MessageSquarePlus, RefreshCw, Send } from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import {
  supportBodyLimit,
  supportPageSize,
  supportCategories,
  supportFilters,
  supportSubjectLimit,
  type SupportFilter,
  type SupportPage,
  type SupportTicket,
} from "@/lib/support";
import { useAuth } from "./auth-provider";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import "./support-center.css";

type Refresh = () => Promise<void>;
type View = SupportFilter | "unread";
const date = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Seoul",
});
const labels = { ...supportFilters, unread: "새 답변" };
const send = <T,>(uid: string, body: unknown, signal?: AbortSignal) =>
  api<T>("/api/support", { method: "POST", body: JSON.stringify(body), signal }, uid);
const message = (error: unknown) =>
  error instanceof ApiError
    ? error.message
    : "서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.";

export function SupportCenter({ onRefresh }: { onRefresh?: Refresh }) {
  const { user } = useAuth();
  if (!user) return null;
  return <TicketList key={user.uid} owner={user.uid} onRefresh={onRefresh} />;
}

function TicketList({ owner, onRefresh }: { owner: string; onRefresh?: Refresh }) {
  const operator = !!onRefresh;
  const [filter, setFilter] = useState<View>(operator ? "pending" : "all");
  const [page, setPage] = useState<SupportPage>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<SupportTicket | "ask">();
  const [version, setVersion] = useState(0);
  const choices: View[] = operator ? ["pending", "answered", "all"] : ["all", "unread"];
  const activeRequest = useRef<AbortController | null>(null);

  const load = useCallback(
    (cursor?: SupportPage["next"]) => {
      activeRequest.current?.abort();
      const request = new AbortController();
      activeRequest.current = request;
      const body = operator
        ? { action: "queue", filter, cursor }
        : { action: "list", onlyUnread: filter === "unread", cursor };
      return send<SupportPage>(owner, body, request.signal)
        .then((data) => {
          if (request.signal.aborted) return;
          setError("");
          setPage((prev) => {
            if (!cursor || !prev) return data;
            const ids = new Set(prev.tickets.map((item) => item.id));
            return {
              ...data,
              tickets: [...prev.tickets, ...data.tickets.filter((item) => !ids.has(item.id))],
            };
          });
        })
        .catch((e) => {
          if (!request.signal.aborted) setError(message(e));
        })
        .finally(() => {
          if (!request.signal.aborted) setBusy(false);
        });
    },
    [owner, operator, filter],
  );

  useEffect(() => {
    void load();
    return () => activeRequest.current?.abort();
  }, [load, version]);

  // A reply can arrive while the dashboard is in another tab. Keep
  // an open form, an expanded history and its reading position untouched.
  useEffect(() => {
    if (selected || busy || !page || page.tickets.length > supportPageSize) return;
    const onFocus = () => {
      void load();
      void onRefresh?.();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [selected, busy, page, load, onRefresh]);

  function refresh(next: View, status = "") {
    setNotice(status);
    setFilter(next);
    setPage(undefined);
    setBusy(true);
    setError("");
    setVersion((n) => n + 1);
    if (onRefresh) void onRefresh();
    else window.dispatchEvent(new Event("support-updated"));
  }

  async function open(ticket: SupportTicket) {
    setSelected(ticket);
    if (operator || !ticket.unread || !ticket.answer) return;
    try {
      await send(owner, { action: "read", id: ticket.id });
      setPage(
        (prev) =>
          prev && {
            ...prev,
            tickets:
              filter === "unread"
                ? prev.tickets.filter((t) => t.id !== ticket.id)
                : prev.tickets.map((t) => (t.id === ticket.id ? { ...t, unread: false } : t)),
          },
      );
      window.dispatchEvent(new Event("support-updated"));
    } catch {
      setNotice("답변은 열었지만 읽음 상태를 저장하지 못했어요. 다시 열어 주세요.");
    }
  }

  return (
    <section className="help-center">
      <header className="help-heading">
        <div>
          <h1>{operator ? "고객센터 문의" : "고객센터"}</h1>
          <p>
            {operator
              ? "회원이 보낸 문의를 확인하고 답변해 주세요."
              : "이즈마이페이지 이용 중 궁금한 점을 남겨 주세요. 답변은 여기서 확인할 수 있어요."}
          </p>
        </div>
        {!operator && (
          <Button onClick={() => setSelected("ask")}>
            <MessageSquarePlus size={18} aria-hidden />
            문의하기
          </Button>
        )}
      </header>
      <div className="help-tools">
        <div role="group" aria-label="문의 상태">
          {choices.map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === filter}
              onClick={() => {
                if (filter !== key) refresh(key);
              }}
            >
              {!operator && key === "all" ? "내 문의" : labels[key]}
            </button>
          ))}
        </div>
        <button type="button" disabled={busy} onClick={() => refresh(filter)} aria-label="목록 새로고침">
          <RefreshCw size={17} aria-hidden />
          <span>새로고침</span>
        </button>
      </div>
      {notice && (
        <p role="status" className="help-notice">
          {notice}
        </p>
      )}
      <div className="help-list" aria-busy={busy}>
        {page?.tickets.map((item) => (
          <button type="button" key={item.id} className="help-ticket" onClick={() => void open(item)}>
            <span className="help-meta">
              <span
                className="help-status"
                data-status={item.unread ? "new" : item.answer ? "done" : "pending"}
              >
                {item.unread ? "새 답변" : item.answer ? "답변 완료" : "답변 대기"}
              </span>
              <span>{item.category}</span>
              <time dateTime={new Date(item.createdAt).toISOString()}>{date.format(item.createdAt)}</time>
            </span>
            <strong>{item.subject}</strong>
            {item.sender && <span className="help-sender">{item.sender}</span>}
            <ChevronRight size={19} aria-hidden />
          </button>
        ))}
        {busy && (
          <p className="help-state" role="status">
            문의를 불러오고 있어요…
          </p>
        )}
        {error && (
          <p className="help-state" role="alert">
            {error}
            <Button size="sm" variant="outline" onClick={() => refresh(filter)}>
              다시 시도
            </Button>
          </p>
        )}
        {page && !page.tickets.length && !page.next && !busy && !error && (
          <div className="help-empty">
            <Headphones size={28} strokeWidth={1.7} aria-hidden />
            <strong>
              {filter === "unread"
                ? "새로 도착한 답변이 없어요."
                : filter === "pending"
                  ? "답변을 기다리는 문의가 없어요."
                  : filter === "answered"
                    ? "답변한 문의가 없어요."
                    : operator
                      ? "접수된 문의가 없어요."
                      : "아직 남긴 문의가 없어요."}
            </strong>
            {!operator && filter === "all" && (
              <p>홈페이지 제작, 구독과 결제, 계정에 관해 문의할 수 있어요.</p>
            )}
          </div>
        )}
      </div>
      {page?.next && !busy && !error && (
        <Button
          className="help-more"
          variant="outline"
          onClick={() => {
            setBusy(true);
            void load(page.next);
          }}
        >
          더 보기
        </Button>
      )}
      {selected && (
        <SupportDialog
          owner={owner}
          operator={operator}
          selected={selected}
          close={() => setSelected(undefined)}
          onSent={() => {
            setSelected(undefined);
            refresh(
              operator ? filter : "all",
              operator
                ? "답변을 보냈어요. 회원의 고객센터에 표시됩니다."
                : "문의가 접수됐어요. 답변이 오면 고객센터에 표시됩니다.",
            );
          }}
        />
      )}
    </section>
  );
}

function SupportDialog({
  owner,
  operator,
  selected,
  close,
  onSent,
}: {
  owner: string;
  operator: boolean;
  selected: SupportTicket | "ask";
  close: () => void;
  onSent: () => void;
}) {
  const ticket = selected === "ask" ? null : selected;
  const canWrite = !ticket || (operator && !ticket.answer);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<string>(supportCategories[0]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const id = useRef("");
  const dirty = canWrite && !!(subject.trim() || text.trim());
  const ready = !!text.trim() && (!!ticket || !!subject.trim());

  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  function dismiss() {
    if (lock.current) return;
    if (dirty && !window.confirm("작성 중인 내용이 있어요. 보내지 않고 닫을까요?")) return;
    close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || !ready || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!ticket) id.current ||= crypto.randomUUID();
      await send(
        owner,
        ticket
          ? { action: "answer", id: ticket.id, answer: text.trim() }
          : { action: "ask", id: id.current, category, subject: subject.trim(), question: text.trim() },
      );
      onSent();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    } finally {
      lock.current = false;
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <DialogContent className="help-dialog">
        <DialogTitle>{ticket ? ticket.subject : "문의하기"}</DialogTitle>
        <DialogDescription>
          {ticket ? (
            <>
              {ticket.category} · {date.format(ticket.createdAt)}
              {ticket.sender && <span className="help-sender">{ticket.sender}</span>}
            </>
          ) : (
            "문의 내용을 남기면 운영자가 확인 후 이곳에서 답변해 드려요."
          )}
        </DialogDescription>
        {ticket && (
          <div className="help-conversation">
            <section>
              <h3>{operator ? "회원 문의" : "내 문의"}</h3>
              <p>{ticket.question}</p>
            </section>
            {ticket.answeredAt ? (
              <section className="help-response">
                <h3>
                  <Headphones size={16} aria-hidden />
                  고객센터 답변
                </h3>
                <p>{ticket.answer}</p>
                <time dateTime={new Date(ticket.answeredAt).toISOString()}>
                  {date.format(ticket.answeredAt)}
                </time>
              </section>
            ) : (
              !operator && <p>답변을 기다리고 있어요. 답변이 오면 고객센터 메뉴에 표시됩니다.</p>
            )}
          </div>
        )}
        {canWrite ? (
          <form onSubmit={submit}>
            {!ticket && (
              <>
                <label>
                  문의 유형
                  <select disabled={busy} value={category} onChange={(e) => setCategory(e.target.value)}>
                    {supportCategories.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <label>
                  제목
                  <textarea
                    className="help-subject"
                    rows={2}
                    value={subject}
                    disabled={busy}
                    required
                    maxLength={supportSubjectLimit}
                    placeholder="문의 제목을 적어 주세요"
                    onChange={(e) => setSubject(e.target.value.replace(/[\r\n]+/g, " "))}
                  />
                </label>
              </>
            )}
            <label>
              {ticket ? "답변 내용" : "문의 내용"}
              <textarea
                required
                rows={6}
                value={text}
                disabled={busy}
                aria-describedby="message-tip"
                maxLength={supportBodyLimit}
                onChange={(e) => setText(e.target.value)}
                placeholder={ticket ? "회원에게 전할 답변을 적어 주세요" : "어떤 점이 궁금하신가요?"}
              />
            </label>
            <div id="message-tip">
              <span>
                {ticket
                  ? "보내면 회원에게 바로 표시되며 수정할 수 없어요."
                  : "비밀번호, 인증번호, 카드번호는 적지 마세요."}
              </span>
              <span>
                {text.length.toLocaleString("ko-KR")} / {supportBodyLimit.toLocaleString("ko-KR")}
              </span>
            </div>
            {error && <p role="alert">{error}</p>}
            <div className="help-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={dismiss}>
                취소
              </Button>
              <Button type="submit" disabled={!ready || busy}>
                <Send size={16} aria-hidden />
                {busy ? "보내는 중…" : ticket ? "답변 보내기" : "문의 보내기"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="help-actions">
            <Button onClick={dismiss}>확인</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
