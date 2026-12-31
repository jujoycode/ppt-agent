import { createContext, useContext, useEffect, useState } from 'react';

/** @type {import('react').Context<((id:string)=>Promise<Blob|undefined>) | null>} */
export const PhotoAssets = createContext(null);

export function PhotoView({ id, style }) {
  const read = useContext(PhotoAssets);
  const [asset, setAsset] = useState(null);
  useEffect(() => {
    let active = true, url;
    if (read) void read(id).then(blob => {
      if (!active) return;
      if (blob) url = URL.createObjectURL(blob);
      setAsset({ id, read, url });
    }, () => { if (active) setAsset({ id, read }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [id, read]);
  const resolved = asset?.read === read && asset.id === id ? asset : null;
  return <div className="slide-layer ppt-placed-photo" style={style}>
    {resolved?.url ? <img src={resolved.url} alt="Attached photo" draggable={false} />
      : <span>{!read || resolved ? 'Photo unavailable' : 'Loading photo…'}</span>}
  </div>;
}
