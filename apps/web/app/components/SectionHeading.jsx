export default function SectionHeading({ children }) {
  return (
    <div>
      <h2 className='section-heading text-2xl font-bold'>{children}</h2>
      <div className='section-underline' />
    </div>
  );
}
