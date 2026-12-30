import { forwardRef, type ComponentPropsWithoutRef, type ReactElement } from 'react';
import { Layers, Map, Plus } from 'lucide-react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui';

export function Brand({ size = 31 }) {
  return <span className="brand-mark" style={{ width: size, height: size }}>
    <Layers size={size * 0.57} strokeWidth={2.15} />
  </span>;
}

export const IconButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & { label: string }>(function IconButton({ label, className = '', ...props }, ref) {
  return <Button ref={ref} type="button" variant="ghost" size="icon" title={label} aria-label={label}
    className={'icon-button ' + className} {...props} />;
});

export function AddSlideMenu({ onAdd, onAddMap, children }: {
  onAdd: () => void;
  onAddMap?: () => void;
  children: ReactElement;
}) {
  if (!onAddMap) return children;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
    <DropdownMenuContent align="end" data-ppt-agent="menu" sideOffset={4}>
      <DropdownMenuItem onSelect={onAdd}><Plus size={14} /> Add slide</DropdownMenuItem>
      <DropdownMenuItem onSelect={onAddMap}><Map size={14} /> Add map slide</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
