export function arcPoint(radius: number, angle: number) {
  const radians = angle * Math.PI / 180;
  return { x: 32 + radius * Math.cos(radians), y: 380 + radius * Math.sin(radians) };
}

export function fanSlice(inner: number, outer: number, start: number, end: number) {
  const a = arcPoint(outer, start), b = arcPoint(outer, end);
  const c = arcPoint(inner, end), d = arcPoint(inner, start);
  const large = end - start > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y} Z`;
}

export function fanAngles(index: number, count: number, center = 0, span = 180) {
  const start = center - span / 2 + index * span / count;
  return { start: start + 0.7, end: start + span / count - 0.7, middle: start + span / count / 2 };
}
