"use client";

import { useCallback, useState } from "react";
import type { ActivityOrderBy } from "@/lib/finance/activity-order";
import type { FinanceActivity } from "@/lib/finance/types";
import type { SortDirection } from "@/lib/list-order";
import { requestJson } from "@/lib/finance/client";
import { useListRequest } from './shared/list/use-list-request';

type Boundary={at:string;id:string};
type Page={items:FinanceActivity[];next:Boundary|null;/** Hanya ada pada hasil pencarian. */total?:number};
/** `kind` "all", satu jenis transaksi, atau "non_routine" (yang bertanda "Tidak rutin"). Query keys isolate direction/filter/orderBy changes; obsolete responses never replace the current page. */
export function useActivityPage(initial:FinanceActivity[],kind:string,history:boolean,direction:SortDirection,orderBy:ActivityOrderBy="occurred",search="") {
  const queryKey=JSON.stringify([kind,history,direction,orderBy,search]);
  const [navigation,setNavigation]=useState<{key:string;trail:(Boundary|null)[]}>({key:queryKey,trail:[null]});
  const trail=navigation.key===queryKey?navigation.trail:[null];
  const [retry,setRetry]=useState(0);
  const after=trail.at(-1)??null;
  const requestKey=queryKey+JSON.stringify(after);
  const load=useCallback((signal:AbortSignal)=>{
    // Kata pencarian dikirim di isi permintaan, bukan di alamat, supaya tidak masuk log server.
    if(search)return requestJson<Page>("/api/finance/search",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal,
      body:JSON.stringify({query:search,history,direction,orderBy,...(kind==="all"?{}:kind==="non_routine"?{nonRoutine:true}:{kind}),...(after?{after}:{})})});
    const params=new URLSearchParams({kind:kind==="all"||kind==="non_routine"?"":kind,history:String(history),direction});
    if(orderBy!=="occurred")params.set("orderBy",orderBy);
    if(kind==="non_routine")params.set("nonRoutine","true");
    if(after)params.set("after",JSON.stringify(after));
    return requestJson<Page>("/api/finance/activities?"+params,{cache:"no-store",signal});
  },[kind,history,direction,orderBy,after,search]);
  const initialKey=JSON.stringify(["all",false,"desc","occurred",""])+"null";
  const {data:page,loading,error}=useListRequest<Page>({scope:requestKey,requestKey:JSON.stringify([requestKey,retry]),revision:initial,load,
    initial:{scope:initialKey,requestKey:JSON.stringify([initialKey,0]),value:{items:initial.slice(0,50),next:initial.length>50?{at:initial[49].cursorTime??initial[49].occurredAt,id:initial[49].id}:null}}});
  return {items:page?.items??[],total:page?.total,loading,error,pageNumber:trail.length,
    next:()=>{if(page?.next&&!loading)setNavigation({key:queryKey,trail:[...trail,page.next]});},hasNext:!!page?.next,
    previous:()=>{if(!loading&&trail.length>1)setNavigation({key:queryKey,trail:trail.slice(0,-1)});},retry:()=>setRetry(value=>value+1) };
}
