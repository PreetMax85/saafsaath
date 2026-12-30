/** The yellow title area and painted kerb at the top of every inner page. */
export function PageHead({ title, children, width = "max-w-2xl" }: { title: React.ReactNode; children?: React.ReactNode; width?: string }) {
  return (
    <div className="bg-vis"><div className={`mx-auto ${width} px-4 pb-5 pt-3 sm:pt-6`}><h1>{title}</h1>{children && <div className="mt-1.5 text-lg leading-snug">{children}</div>}</div><div className="kerb" aria-hidden /></div>
  );
}
