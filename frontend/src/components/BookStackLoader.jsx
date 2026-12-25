import { useEffect, useMemo, useRef } from 'react';
import timingData from '../assets/timingLottie.json';

function solveCubicBezierX(x, x1, x2) {
    let t = x;
    for (let i = 0; i < 6; i++) {
        const u = 1 - t;
        const cx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t - x;
        const dcx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
        if (Math.abs(dcx) < 1e-6) break;
        t = Math.min(1, Math.max(0, t - cx / dcx));
    }
    return t;
}

function cubicBezier(x1, y1, x2, y2, linearT) {
    if (linearT <= 0) return 0;
    if (linearT >= 1) return 1;
    const t = solveCubicBezierX(linearT, x1, x2);
    const u = 1 - t;
    return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

function lerpSpatialPoint(p0, p3, to, ti, u) {
    if (!to && !ti) {
        return p0.map((v, idx) => v + ((p3[idx] ?? v) - v) * u);
    }
    const hasTangent = [0, 1].some(
        idx => Math.abs(to?.[idx] || 0) > 1e-5 || Math.abs(ti?.[idx] || 0) > 1e-5
    );
    if (!hasTangent) {
        return p0.map((v, idx) => v + ((p3[idx] ?? v) - v) * u);
    }
    const mu = 1 - u;
    const w0 = mu * mu * mu;
    const w1 = 3 * mu * mu * u;
    const w2 = 3 * mu * u * u;
    const w3 = u * u * u;
    return [0, 1].map((idx) => {
        const v0 = p0[idx] ?? 0;
        const v3 = p3[idx] ?? v0;
        const c1 = v0 + (to?.[idx] ?? 0);
        const c2 = v3 + (ti?.[idx] ?? 0);
        return w0 * v0 + w1 * c1 + w2 * c2 + w3 * v3;
    });
}

function getEaseParams(curr) {
    const ox = Array.isArray(curr.o?.x) ? curr.o.x[0] : (curr.o?.x ?? 0);
    const oy = Array.isArray(curr.o?.y) ? curr.o.y[0] : (curr.o?.y ?? 0);
    const ix = Array.isArray(curr.i?.x) ? curr.i.x[0] : (curr.i?.x ?? 1);
    const iy = Array.isArray(curr.i?.y) ? curr.i.y[0] : (curr.i?.y ?? 1);
    return [ox, oy, ix, iy];
}

function sampleProp(prop, frame, isSpatial = false) {
    if (!prop) return 0;
    if (prop.a !== 1 || !Array.isArray(prop.k)) {
        return prop.k;
    }
    const kfs = prop.k;
    if (kfs.length === 0) return 0;
    if (frame <= kfs[0].t) return kfs[0].s;
    const last = kfs[kfs.length - 1];
    if (frame >= last.t) return last.s;

    for (let idx = 0; idx < kfs.length - 1; idx++) {
        const curr = kfs[idx];
        const next = kfs[idx + 1];
        if (frame >= curr.t && frame <= next.t) {
            if (curr.h) return curr.s;
            const span = next.t - curr.t;
            const rawT = span > 0 ? (frame - curr.t) / span : 1;
            const endVal = next.s !== undefined ? next.s : curr.e;
            const [ox, oy, ix, iy] = getEaseParams(curr);
            const eased = cubicBezier(ox, oy, ix, iy, rawT);

            if (Array.isArray(curr.s)) {
                if (isSpatial) {
                    return lerpSpatialPoint(curr.s, endVal || curr.s, curr.to, next.ti, eased);
                }
                return curr.s.map((v, vi) => v + ((endVal?.[vi] ?? v) - v) * eased);
            }
            const sv = curr.s ?? 0;
            const ev = endVal ?? sv;
            return sv + (ev - sv) * eased;
        }
    }
    return last.s;
}

function lerpVecPairs(aList = [], bList = [], t) {
    const len = Math.min(aList.length, bList.length);
    const out = new Array(len);
    for (let k = 0; k < len; k++) {
        const ax = aList[k]?.[0] ?? 0;
        const ay = aList[k]?.[1] ?? 0;
        const bx = bList[k]?.[0] ?? ax;
        const by = bList[k]?.[1] ?? ay;
        out[k] = [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    return out;
}

function sampleShape(prop, frame) {
    if (!prop) return null;
    if (prop.a !== 1 || !Array.isArray(prop.k)) {
        return prop.k;
    }
    const kfs = prop.k;
    if (kfs.length === 0) return null;
    if (frame <= kfs[0].t) return kfs[0].s?.[0] || null;
    const last = kfs[kfs.length - 1];
    if (frame >= last.t) return last.s?.[0] || null;

    for (let idx = 0; idx < kfs.length - 1; idx++) {
        const curr = kfs[idx];
        const next = kfs[idx + 1];
        if (frame >= curr.t && frame <= next.t) {
            const s0 = curr.s?.[0];
            const s1 = next.s?.[0] || s0;
            if (!s0) return null;
            if (curr.h) return s0;

            const span = next.t - curr.t;
            const rawT = span > 0 ? (frame - curr.t) / span : 1;
            const [ox, oy, ix, iy] = getEaseParams(curr);
            const eased = cubicBezier(ox, oy, ix, iy, rawT);

            return {
                c: s0.c,
                v: lerpVecPairs(s0.v, s1.v, eased),
                i: lerpVecPairs(s0.i, s1.i, eased),
                o: lerpVecPairs(s0.o, s1.o, eased),
            };
        }
    }
    return last.s?.[0] || null;
}

function buildPathD(shape) {
    if (!shape || !Array.isArray(shape.v) || shape.v.length === 0) return '';
    const { v, i = [], o = [], c } = shape;
    const parts = [`M${v[0][0].toFixed(2)},${v[0][1].toFixed(2)}`];
    const segCount = c ? v.length : v.length - 1;

    for (let k = 0; k < segCount; k++) {
        const next = (k + 1) % v.length;
        const cp1x = v[k][0] + (o[k]?.[0] || 0);
        const cp1y = v[k][1] + (o[k]?.[1] || 0);
        const cp2x = v[next][0] + (i[next]?.[0] || 0);
        const cp2y = v[next][1] + (i[next]?.[1] || 0);
        parts.push(
            `C${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${v[next][0].toFixed(2)},${v[next][1].toFixed(2)}`
        );
    }
    if (c) parts.push('Z');
    return parts.join(' ');
}

function buildEllipseD(elItem) {
    const [w, h] = elItem?.s?.k || [0, 0];
    const [cx, cy] = elItem?.p?.k || [0, 0];
    const rx = (w / 2).toFixed(2);
    const ry = (h / 2).toFixed(2);
    const topY = (cy - h / 2).toFixed(2);
    const botY = (cy + h / 2).toFixed(2);
    const cxStr = cx.toFixed(2);
    return `M${cxStr},${topY} A${rx},${ry} 0 1 1 ${cxStr},${botY} A${rx},${ry} 0 1 1 ${cxStr},${topY} Z`;
}

function lottieRgb(arr) {
    if (!Array.isArray(arr)) return '#000000';
    const r = Math.round((arr[0] || 0) * 255);
    const g = Math.round((arr[1] || 0) * 255);
    const b = Math.round((arr[2] || 0) * 255);
    return `rgb(${r}, ${g}, ${b})`;
}

function formatLayerTransform(ks, frame) {
    const p = sampleProp(ks?.p, frame, true) || [0, 0];
    const a = sampleProp(ks?.a, frame) || [0, 0];
    const r = sampleProp(ks?.r, frame);
    const rotVal = Array.isArray(r) ? r[0] : (r || 0);
    const s = sampleProp(ks?.s, frame) || [100, 100];
    return `translate(${p[0].toFixed(2)}, ${p[1].toFixed(2)}) rotate(${rotVal.toFixed(2)}) scale(${(s[0] / 100).toFixed(3)}, ${(s[1] / 100).toFixed(3)}) translate(${(-a[0]).toFixed(2)}, ${(-a[1]).toFixed(2)})`;
}

export default function BookStackLoader({ size }) {
    const layerRefs = useRef([]);
    const pathRefs = useRef({});

    const { precompTransform, renderLayers, layerByInd } = useMemo(() => {
        const compLayer = timingData.layers?.[0];
        const compKs = compLayer?.ks || {};
        const ca = compKs.a?.k || [300, 175];
        const cp = compKs.p?.k || [125, 125];
        const cs = compKs.s?.k || [70, 70];
        const cr = compKs.r?.k || 0;
        const preTf = `translate(${cp[0]}, ${cp[1]}) rotate(${cr}) scale(${cs[0] / 100}, ${cs[1] / 100}) translate(${-ca[0]}, ${-ca[1]})`;

        const assetLayers = timingData.assets?.[0]?.layers || [];
        const byInd = {};
        assetLayers.forEach((l) => { byInd[l.ind] = l; });

        const ordered = [...assetLayers]
            .reverse()
            .filter(l => !l.hd)
            .map((layer) => {
                const shapes = layer.shapes || [];
                const trimItem = shapes.find(it => it.ty === 'tm');
                const groups = [...shapes]
                    .filter(it => it.ty === 'gr')
                    .reverse()
                    .map((grp, gi) => {
                        const items = grp.it || [];
                        const shItems = items.filter(it => it.ty === 'sh');
                        const elItem = items.find(it => it.ty === 'el');
                        const fillItem = items.find(it => it.ty === 'fl');
                        const strokeItem = items.find(it => it.ty === 'st');
                        const tr = items.find(it => it.ty === 'tr');

                        const p = tr?.p?.k || [0, 0];
                        const a = tr?.a?.k || [0, 0];
                        const s = tr?.s?.k || [100, 100];
                        const r = tr?.r?.k || 0;
                        const o = (tr?.o?.k ?? 100) / 100;

                        const hasAnimatedShape = shItems.some(sh => sh.ks?.a === 1);
                        const initialD = elItem
                            ? buildEllipseD(elItem)
                            : shItems.map(sh => buildPathD(sampleShape(sh.ks, layer.ip || 0))).join(' ');

                        return {
                            key: `${layer.ind}-${gi}`,
                            shItems,
                            hasAnimatedShape,
                            hasTrim: Boolean(elItem && trimItem),
                            trimItem,
                            initialD,
                            fill: fillItem ? lottieRgb(fillItem.c?.k) : 'none',
                            fillRule: fillItem?.r === 2 ? 'evenodd' : 'nonzero',
                            stroke: strokeItem ? lottieRgb(strokeItem.c?.k) : 'none',
                            strokeWidth: strokeItem ? (strokeItem.w?.k ?? 1) : 0,
                            opacity: o,
                            transform: `translate(${p[0]}, ${p[1]}) rotate(${r}) scale(${s[0] / 100}, ${s[1] / 100}) translate(${-a[0]}, ${-a[1]})`
                        };
                    });

                return {
                    ind: layer.ind,
                    ip: layer.ip ?? 0,
                    op: layer.op ?? 72,
                    parent: layer.parent,
                    ks: layer.ks,
                    trimItem,
                    groups
                };
            });

        return { precompTransform: preTf, renderLayers: ordered, layerByInd: byInd };
    }, []);

    useEffect(() => {
        let rafId;
        const startTime = performance.now();
        const fps = timingData.fr || 30;
        const startFrame = timingData.ip || 0;
        const totalFrames = (timingData.op || 72) - startFrame;

        const getWorldTransform = (layer, frame) => {
            const chain = [];
            let cur = layer;
            while (cur) {
                chain.push(formatLayerTransform(cur.ks, frame));
                cur = cur.parent != null ? layerByInd[cur.parent] : null;
            }
            return chain.reverse().join(' ');
        };

        const tick = (now) => {
            const elapsedSec = (now - startTime) / 1000;
            const frame = startFrame + ((elapsedSec * fps) % totalFrames);

            renderLayers.forEach((layer, idx) => {
                const layerEl = layerRefs.current[idx];
                if (!layerEl) return;

                const visible = frame >= layer.ip && frame < layer.op;
                if (!visible) {
                    layerEl.setAttribute('display', 'none');
                    return;
                }
                layerEl.removeAttribute('display');
                layerEl.setAttribute('transform', getWorldTransform(layer, frame));

                const opVal = sampleProp(layer.ks?.o, frame);
                const opacityNum = Array.isArray(opVal) ? opVal[0] : (opVal ?? 100);
                layerEl.setAttribute('opacity', (opacityNum / 100).toFixed(3));

                layer.groups.forEach((grp) => {
                    const pathEl = pathRefs.current[grp.key];
                    if (!pathEl) return;

                    if (grp.hasAnimatedShape) {
                        const dStr = grp.shItems.map(sh => buildPathD(sampleShape(sh.ks, frame))).join(' ');
                        pathEl.setAttribute('d', dStr);
                    }

                    if (grp.hasTrim && grp.trimItem) {
                        const ts = sampleProp(grp.trimItem.s, frame) ?? 0;
                        const te = sampleProp(grp.trimItem.e, frame) ?? 100;
                        const toDeg = sampleProp(grp.trimItem.o, frame) ?? 0;
                        const len = (((te - ts) % 100) + 100) % 100;
                        const startPct = (((ts + (toDeg / 360) * 100) % 100) + 100) % 100;
                        pathEl.setAttribute('stroke-dasharray', `${len.toFixed(2)} ${(100 - len).toFixed(2)}`);
                        pathEl.setAttribute('stroke-dashoffset', (-startPct).toFixed(2));
                    }
                });
            });

            rafId = requestAnimationFrame(tick);
        };

        tick(startTime);
        return () => cancelAnimationFrame(rafId);
    }, [renderLayers, layerByInd]);

    const isInline = typeof size === 'number' && size <= 14;
    const widthPx = isInline ? 20 : (typeof size === 'number' ? size * 4 : 112);
    const heightPx = widthPx;

    return (
        <span
            className={`book-stack-loader ${isInline ? 'book-stack-loader-inline' : ''}`}
            role="status"
            aria-label="Loading"
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: widthPx,
                height: heightPx,
                verticalAlign: 'middle',
                flexShrink: 0
            }}
        >
            <svg
                viewBox={isInline ? '28 28 194 194' : '15 15 220 220'}
                width="100%"
                height="100%"
                style={{ overflow: isInline ? 'hidden' : 'visible', display: 'block' }}
            >
                <g transform={precompTransform}>
                    {renderLayers.map((layer, idx) => (
                        <g
                            key={layer.ind}
                            ref={(el) => { layerRefs.current[idx] = el; }}
                        >
                            {layer.groups.map((grp) => (
                                <path
                                    key={grp.key}
                                    ref={(el) => {
                                        if (grp.hasAnimatedShape || grp.hasTrim) {
                                            pathRefs.current[grp.key] = el;
                                        }
                                    }}
                                    d={grp.initialD}
                                    fill={grp.fill}
                                    fillRule={grp.fillRule}
                                    stroke={grp.stroke}
                                    strokeWidth={grp.strokeWidth}
                                    strokeLinecap="butt"
                                    strokeLinejoin="miter"
                                    pathLength={grp.hasTrim ? 100 : undefined}
                                    opacity={grp.opacity}
                                    transform={grp.transform}
                                />
                            ))}
                        </g>
                    ))}
                </g>
            </svg>
        </span>
    );
}
