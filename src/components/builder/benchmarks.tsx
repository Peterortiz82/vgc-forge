"use client";

import { Shield, Swords } from "lucide-react";
import type { Benchmark, SetBenchmarks } from "@/lib/damage/benchmarks";

/**
 * Renders damage benchmarks for one set. Purely presentational: the numbers come
 * from the simulator on the server (see `src/lib/damage/oracle.ts`), which cannot
 * run in the browser.
 */

function Row({ line }: { line: Benchmark }) {
  return (
    <li className={`benchmark benchmark-${line.severity}`}>
      <span className="benchmark-text">{line.text}</span>
      <span className="benchmark-against" title={`vs ${line.against}`}>
        vs #{line.threatRank} {line.against}
      </span>
    </li>
  );
}

export default function BenchmarkPanel({
  benchmarks,
  loading,
}: {
  benchmarks?: SetBenchmarks;
  loading?: boolean;
}) {
  if (loading)
    return (
      <div className="benchmark-block">
        <p className="benchmark-empty">Calculating damage benchmarks…</p>
      </div>
    );
  if (!benchmarks) return null;
  const { survival, offense } = benchmarks;
  if (!survival.length && !offense.length) return null;
  return (
    <div className="benchmark-block">
      {survival.length > 0 && (
        <>
          <p className="tiny-label benchmark-heading">
            <Shield size={11} /> What it lives through
          </p>
          <ul className="benchmark-list">
            {survival.map((line) => (
              <Row key={`${line.threatId}-${line.moveName}`} line={line} />
            ))}
          </ul>
        </>
      )}
      {offense.length > 0 && (
        <>
          <p className="tiny-label benchmark-heading">
            <Swords size={11} /> What it threatens
          </p>
          <ul className="benchmark-list">
            {offense.map((line) => (
              <Row key={`${line.threatId}-${line.moveName}`} line={line} />
            ))}
          </ul>
        </>
      )}
      <p className="benchmark-caveat">{benchmarks.caveat}</p>
    </div>
  );
}
