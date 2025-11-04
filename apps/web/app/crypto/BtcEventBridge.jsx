'use client';
import { useEffect } from 'react';
import { useBtcLive } from './BtcLiveContext.js';

export default function BtcEventBridge(){
  const { price, updatedAt } = useBtcLive?.() || {};
  useEffect(()=>{
    if (typeof window !== 'undefined' && typeof price === 'number') {
      window.dispatchEvent(new CustomEvent('btc:tick', { detail:{ price, updatedAt } }));
    }
  }, [price, updatedAt]);
  return null;
}
