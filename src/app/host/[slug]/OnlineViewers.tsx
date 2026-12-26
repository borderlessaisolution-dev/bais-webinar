"use client";

import { memo, useEffect, useRef, useState } from "react";
import { RoomEvent, type Room } from "livekit-client";
import { onlineStudents, type OnlineStudent } from "@/lib/online-students";
import { BOT_NAMES, classroomSize } from "@/lib/qa";

export function useOnlineStudents(room: Room, connected: boolean) {
  const [students, setStudents] = useState<OnlineStudent[]>([]);
  useEffect(() => {
    if (!connected) return;
    function sync() {
      const next = onlineStudents(room.remoteParticipants.values());
      setStudents(prev => prev.length === next.length &&
        next.every((s, i) => s.id === prev[i].id && s.name === prev[i].name) ? prev : next);
    }
    room.on(RoomEvent.ParticipantConnected, sync);
    room.on(RoomEvent.ParticipantDisconnected, sync);
    room.on(RoomEvent.Reconnected, sync);
    sync();
    const timer = setInterval(sync, 3000);
    return () => {
      clearInterval(timer);
      room.off(RoomEvent.ParticipantConnected, sync);
      room.off(RoomEvent.ParticipantDisconnected, sync);
      room.off(RoomEvent.Reconnected, sync);
    };
  }, [room, connected]);
  return connected ? students : [];
}

export const OnlineViewers = memo(function OnlineViewers({ students, connected, includePractice }: {
  students: OnlineStudent[];
  connected: boolean;
  includePractice: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const count = students.length;
  const total = includePractice ? classroomSize(count) : count;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={connected ? `查看在线学员，当前 ${count} 人` : "查看在线学员，连接中"}
        title="查看在线学员"
        onClick={() => dialog.current?.showModal()}
        className="shrink-0 cursor-pointer rounded-full bg-white/10 px-3 py-2 text-sm tabular-nums hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
      >
        👀 {connected ? total : "—"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="online-viewers-title"
        className="fixed inset-0 m-auto w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/45"
        onKeyDown={event => event.stopPropagation()}
        onClick={event => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="flex max-h-[80dvh] flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-5 py-3">
            <h2 id="online-viewers-title" className="flex-1 font-bold text-ink">在线学员</h2>
            {connected && (
              <span aria-live="polite" className="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />{count} 人
              </span>
            )}
            <button type="button" aria-label="关闭在线名单" onClick={() => dialog.current?.close()}
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-full text-xl text-slate-500 hover:bg-slate-100">×</button>
          </div>
          {!connected || count === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              {connected ? "暂无学员在线" : "连接后将显示在线名单"}
            </p>
          ) : (
            <ol className="min-h-0 divide-y divide-slate-100 overflow-y-auto overscroll-contain px-5">
              {students.map((student, i) => (
                <li key={student.id} className="flex items-center gap-3 py-3 text-sm">
                  <span aria-hidden="true" className="w-6 shrink-0 text-right text-xs text-slate-400 tabular-nums">{i + 1}</span>
                  <bdi className="min-w-0 font-medium [overflow-wrap:anywhere]">{student.name}</bdi>
                </li>
              ))}
            </ol>
          )}
          {connected && includePractice && (
            <p className="shrink-0 border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
              顶部人数包含 {BOT_NAMES.length} 位虚拟同学，名单只列在线学员。
            </p>
          )}
        </div>
      </dialog>
    </>
  );
});
