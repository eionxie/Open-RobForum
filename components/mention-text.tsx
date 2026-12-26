"use client";

import {withBase} from "@/lib/paths";

export function MentionText({text,onMention}:{text:string;onMention?:(username:string)=>void}){
  const parts=text.split(/(@[A-Za-z0-9_]{3,20})/g);
  return <>{parts.map((part,index)=>{
    const match=part.match(/^@([A-Za-z0-9_]{3,20})$/);if(!match)return <span key={index}>{part}</span>;
    const username=match[1];
    return onMention?<button className="mention-link" key={index} onClick={event=>{event.stopPropagation();onMention(username)}}>{part}</button>:<a className="mention-link" key={index} href={withBase(`/?profile=${encodeURIComponent(username)}`)}>{part}</a>;
  })}</>;
}
