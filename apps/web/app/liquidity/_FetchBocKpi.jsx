'use client';
import { useEffect, useState } from 'react';
export default function _FetchBocKpi(){
  const [data,setData]=useState(null);
  useEffect(()=>{(async()=>{try{
    const r=await fetch('/api/boc/policy',{cache:'no-store'});
    setData(await r.json());
  }catch{}})();},[]);
  return (
    <div className='text-3xl mt-1'>
      {data?.value!=null?Number(data.value).toFixed(2):'—'}
      <span className='text-xs text-white/40 ml-2'>{data?.source?('· '+data.source):''}</span>
    </div>
  );
}
