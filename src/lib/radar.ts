export interface RadarAxis {
	label: string;
	value: number;
}

/** Vertex of axis i of n at fraction f of radius r, axis 0 pointing up and going clockwise. */
export function radarPoint(i: number, n: number, f: number, r: number, cx: number, cy: number) {
	const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
	return { x: cx + Math.cos(a) * r * f, y: cy + Math.sin(a) * r * f };
}

export function radarPolygon(values: number[], r: number, cx: number, cy: number) {
	return values.map((v, i) => radarPoint(i, values.length, v, r, cx, cy)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function radarRing(n: number, f: number, r: number, cx: number, cy: number) {
	return radarPolygon(Array(n).fill(f), r, cx, cy);
}
