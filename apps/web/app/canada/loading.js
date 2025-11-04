import { SkeletonCard } from '../components/Skeletons';
export default function Loading(){
  return <div className='p-6 grid gap-6'><div className='kpi-grid'><SkeletonCard h={96}/><SkeletonCard h={96}/><SkeletonCard h={96}/></div><SkeletonCard h={320}/><SkeletonCard h={320}/></div>;
}
