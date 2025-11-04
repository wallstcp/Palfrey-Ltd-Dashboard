import { KPIGridSkeleton, ChartSkeleton, SkeletonCard } from '../components/Skeletons';

export default function Loading(){
  return (
    <div className='p-6 grid gap-6'>
      <KPIGridSkeleton />
      <ChartSkeleton />
      {/* Keep a generic card to cover any extra chart/section on this page */}
      <SkeletonCard h={280} />
    </div>
  );
}
