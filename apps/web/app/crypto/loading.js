import { KPIGridSkeleton, ChartSkeleton } from '../components/Skeletons';
export default function Loading(){
  return (
    <div className='p-1 grid gap-6'>
      <KPIGridSkeleton />
      <ChartSkeleton />
    </div>
  );
}
