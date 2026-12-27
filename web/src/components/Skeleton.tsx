import { Surface } from './Surface';

type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className = '' }: SkeletonProps) {
  return <div aria-hidden="true" className={`skeleton rounded-md ${className}`} />;
}

export function HistoryListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading history" className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <Surface key={i} className="p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <Skeleton className="h-4 w-48 max-w-[70%]" />
                <Skeleton className="h-4 w-16 rounded-full" />
              </div>
              <Skeleton className="h-3 w-64 max-w-[85%]" />
              <Skeleton className="h-3 w-36" />
            </div>
            <Skeleton className="h-8 w-16 shrink-0 rounded-full" />
          </div>
        </Surface>
      ))}
    </div>
  );
}

export function SavedMediaSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Surface role="status" aria-label="Loading saved media" className="divide-y">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 px-5 py-3.5">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-52 max-w-[75%]" />
            <Skeleton className="h-3 w-40 max-w-[60%]" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
        </div>
      ))}
    </Surface>
  );
}

export function StatsGridSkeleton() {
  return (
    <div role="status" aria-label="Loading stats" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <Surface key={i} className="space-y-2 p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-14" />
        </Surface>
      ))}
    </div>
  );
}

export function PageBootSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading account"
      className="mx-auto max-w-5xl space-y-6 px-3 pb-28 pt-6 sm:px-4"
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-28 rounded-lg" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-8 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
        </div>
      </div>
      <Surface className="space-y-4 p-5 sm:p-7">
        <Skeleton className="h-7 w-64 max-w-[80%]" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <Skeleton className="h-11 flex-1 rounded-xl" />
          <Skeleton className="h-11 w-full rounded-full sm:w-32" />
        </div>
      </Surface>
      <HistoryListSkeleton rows={3} />
    </div>
  );
}
