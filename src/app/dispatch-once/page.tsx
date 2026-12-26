"use client";
import { useEffect, useRef, useState } from "react";
import { Room, ConnectionState, RoomEvent } from "livekit-client";
import { RoomContext, useDataChannel } from "@livekit/components-react";
import { ChatList } from "@/components/live";
import type { ChatMsg } from "@/lib/types";

const line = "请大家刷新一次直播页面，就能看到完整课件。刷新后如果没声音，点一下开启声音。";
function Check({ id }: {id:string}) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  useDataChannel("chat", (m) => {
    if (m.from?.identity !== id + "-assistant") return;
    const p = JSON.parse(new TextDecoder().decode(m.payload));
    if (p.id !== id) return;
    setMsgs(old => [...old, {id:p.id, text:String(p.text).slice(0,200), name:m.from?.name || "学员", ts:Date.now()}]);
  });
  return <div><h2>学生端接收核对 · {msgs.length}</h2><ChatList msgs={msgs}/></div>;
}
export default function Dispatch() {
  const code = useRef<HTMLInputElement>(null);
  const rooms = useRef<Room[]>([]);
  const [reader,setReader] = useState<Room|null>(null);
  const [id,setId] = useState("");
  const [status,setStatus] = useState("未连接");
  const [ready,setReady] = useState(false);
  const started = useRef(false);
  const sent = useRef(false);
  useEffect(()=>{const list=rooms.current;return ()=>{for(const r of list) void r.disconnect();};},[]);
  async function request(action:string) {
    const res=await fetch("/api/dispatch-once",{method:"POST",headers:{"content-type":"application/json","x-dispatch":code.current?.value||""},body:JSON.stringify({action})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error);
    return data;
  }
  async function connect(){
    if(started.current)return;
    started.current=true;
    try {
      setStatus("核对直播间");
      const data=await request("connect");
      const check=new Room();
      const send=new Room();
      rooms.current.push(check,send);
      setId(data.id);
      setReader(check);
      setStatus("连接接收端");
      await check.connect(data.url,data.check,{autoSubscribe:false});
      setStatus("连接小助手");
      const connected=()=>{
        const peer=check.remoteParticipants.get(data.id+"-assistant");
        if (peer?.name==="直播小助手" && send.state===ConnectionState.Connected && check.state===ConnectionState.Connected) {
          setReady(true);setStatus("直播小助手已连接，尚未发送");
        }
      };
      check.on(RoomEvent.ParticipantConnected,connected);
      await send.connect(data.url,data.sender,{autoSubscribe:false});
      connected();
    } catch(e){setStatus("连接失败 "+(e as Error).name+" "+String((e as Error).message).split("wss:")[0].slice(0,70));}
  }
  async function publish(){
    const [check,send]=rooms.current;
    if(sent.current || !ready || check.state!==ConnectionState.Connected || send.state!==ConnectionState.Connected)return;
    sent.current=true;setReady(false);
    try {
      setStatus("申请单次发送");
      const data=await request("reserve");
      if(data.id!==id)throw Error("ID");
      setStatus("正在发到聊天室");
      await send.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({id,text:line})),{reliable:true,topic:"chat"});
      setStatus("已发出，以下为独立接收端");
    }catch{setStatus("发送未确认");}
  }
  return <main className="mx-auto max-w-lg space-y-4 p-6">
    <h1>蓝丝带 · 直播小助手</h1><p>{line}</p>
    <input ref={code} type="password" autoComplete="off" aria-label="单次授权码" className="border p-2"/>
    <button onClick={connect} className="bg-white p-3">连接</button>
    <p>{status}</p>
    <button disabled={!ready} onClick={publish} className="bg-purple-900 p-3 text-white disabled:opacity-40">发送一次</button>
    {reader && <RoomContext.Provider value={reader}><Check id={id}/></RoomContext.Provider>}
  </main>;
}
