'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Nav() {
  const pathname = usePathname() || '/';
  const Item = ({ href, children }) => {
    const active = pathname === href || pathname.startsWith(href + '/');
    return (
      <Link href={href} className={'nav-link ' + (active ? 'nav-active' : '')}>
        {children}
      </Link>
    );
  };
  return (
    <nav className='flex flex-col gap-2'>
      <Item href='/liquidity'>Liquidity</Item>
      <Item href='/crypto'>Crypto</Item>
      <Item href='/canada'>Canada</Item>
    </nav>
  );
}
