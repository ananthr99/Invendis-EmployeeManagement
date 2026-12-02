import { PageHeader } from '../components/ui';

export default function Placeholder({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <p className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-6 text-sm text-muted">
        Not built yet. See the mock screens for the intended layout.
      </p>
    </>
  );
}
