import { useEffect, useState } from 'react'
import { Thermometer } from 'lucide-react'
import { areas } from '@/lib/demo'

export default function Weather({area}: {area:string}) {
  const [temp,setTemp] = useState<string>('…')
  useEffect(()=>{
    const controller = new AbortController()
    const [lat,lon] = [[22.586,88.417],[22.554,88.352],[22.58,88.465],[22.467,88.39]][areas.indexOf(area)] ?? [22.57,88.36]
    fetch('https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lon+'&current=temperature_2m',
      {signal:controller.signal,referrerPolicy:'no-referrer'})
      .then(r=>r.json()).then(d=>{
        const value=d.current?.temperature_2m
        if (!Number.isFinite(value)) throw Error()
        setTemp(Math.round(value)+'°C')
      }).catch(()=>setTemp('Weather unavailable'))
    return ()=>controller.abort()
  },[area])
  return <a href="https://open-meteo.com/" title="Temperature from Open-Meteo" className="inline-flex items-center gap-1 text-sm"><Thermometer size={16}/>{area} · {temp}</a>
}
