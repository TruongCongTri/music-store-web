/**
 * A compact disc drawn in CSS (app/globals.css, `.cd`), for the places the 3D stage doesn't reach: the row of
 * what is playing, the player's sheet, the highlights. `spinning`: it turns (`"paused"` holds it where it is).
 */
export function Cd({ cover, className, spinning }: { cover: string; className?: string; spinning?: boolean | "paused" }) {
  return (
    <span className={className ? `cd ${className}` : "cd"} data-spinning={spinning === "paused" ? "paused" : spinning ? "" : undefined} aria-hidden>
      {cover ? <img className="cd_art" src={cover} alt="" decoding="async" draggable={false} /> : null}
    </span>
  );
}
