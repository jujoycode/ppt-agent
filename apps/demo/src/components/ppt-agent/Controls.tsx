import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { Layers } from 'lucide-react';
import { Button } from './ui';

export function Brand({ size = 31 }) {
  return <span className="brand-mark" style={{ width: size, height: size }}>
    <Layers size={size * 0.57} strokeWidth={2.15} />
  </span>;
}

export const IconButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & { label: string }>(function IconButton({ label, className = '', ...props }, ref) {
  return <Button ref={ref} type="button" variant="ghost" size="icon" title={label} aria-label={label}
    className={'icon-button ' + className} {...props} />;
});
