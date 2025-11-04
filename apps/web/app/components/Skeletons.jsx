export function KPIGridSkeleton(){
  return (
    <div className='grid gap-6 md:grid-cols-2 lg:grid-cols-3'>
      {[...Array(3)].map((_,i)=>(
        <div key={i} className='skel-card shimmer'></div>
      ))}
    </div>
  );
}
export function ChartSkeleton(){
  return (
    <div className='card card-strong'>
      <div className='flex items-baseline justify-between'>
        <div className='shimmer skel-line' style={{width:'180px'}}></div>
        <div className='flex gap-2'>
          <div className='shimmer skel-line' style={{width:'40px'}}></div>
          <div className='shimmer skel-line' style={{width:'40px'}}></div>
          <div className='shimmer skel-line' style={{width:'40px'}}></div>
          <div className='shimmer skel-line' style={{width:'40px'}}></div>
        </div>
      </div>
      <div className='shimmer' style={{height:'300px', marginTop:'16px', borderRadius:'12px'}}></div>
    </div>
  );
}

export function SkeletonCard({ h = 120 }){
  return (
    <div className='card card-strong'>
      <div className='shimmer' style={{ height: h, borderRadius: 12 }} />
    </div>
  );
}
