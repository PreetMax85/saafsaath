import { PageHead } from "@/components/page-head";
import type { Metadata } from "next";
import { MapView } from "@/components/map";
import { getDb } from "@/db";
import { fmtDate, plural } from "@/lib/format";
import { hotspots } from "@/server/community";

export const metadata: Metadata = { title: "Repeat hotspots" };
export default async function Hotspots() {
  const rows = await hotspots(await getDb());
  return (
    <>
    <PageHead title="Places that keep getting dirty" width="max-w-3xl">Three or more cleanups in six months, and it still comes back.</PageHead>
    <div className="mx-auto max-w-3xl px-4 py-6">
      <p>Volunteers cleaned each of these at least three times in six months. That usually means a missing bin or missed collection, not a lack of volunteers. Take this list to your ward office.</p>
      {rows.length === 0 ? <p className="card mt-6 p-5">No repeat hotspots yet.</p> : <>
        <MapView className="no-print my-6 h-72 rounded-[18px]" fit pins={rows.map((r, i) => ({ id: String(i), lat: r.lat, lng: r.lng, type: "drive", label: `${r.area}: cleaned ${r.times} times`, count: r.times }))} />
        <ul className="space-y-2 sm:hidden print:hidden">{rows.map((r, i) => <li key={i} className="card p-4"><p className="font-semibold">{r.area}<span className="hint block font-normal">near {r.lat.toFixed(4)}, {r.lng.toFixed(4)}</span></p><p className="mt-1">Cleaned {plural(r.times, "time")}, {plural(r.bags, "bag")}</p><p className="hint">{fmtDate(r.first)} to {fmtDate(r.last)}</p></li>)}</ul>
        <div className="hidden overflow-x-auto sm:block print:block"><table className="card w-full text-left"><thead><tr className="border-b border-line">{["Area", "Cleaned", "Bags", "First", "Latest"].map((h) => <th key={h} scope="col" className="p-3">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line last:border-0"><th scope="row" className="p-3">{r.area}<span className="hint block font-normal">near {r.lat.toFixed(4)}, {r.lng.toFixed(4)}</span></th><td className="p-3">{plural(r.times, "time")}</td><td className="p-3">{r.bags}</td><td className="whitespace-nowrap p-3">{fmtDate(r.first)}</td><td className="whitespace-nowrap p-3">{fmtDate(r.last)}</td></tr>)}</tbody></table></div>
        <p className="no-print mt-5"><a className="btn" href="/hotspots/export" download>Download as spreadsheet (CSV)</a></p></>}
    </div>
    </>
  );
}
