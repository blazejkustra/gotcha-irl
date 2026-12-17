import { useEffect, useState } from 'react';
import { getJob, listOpenJobs, subscribeJobs, type Job } from '@/lib/jobs';

export function useJob(id: string | undefined): Job | null | undefined {
  const [job, setJob] = useState<Job | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    getJob(id).then(setJob, () => setJob(null));
    return subscribeJobs((changed) => {
      if (changed.id === id) setJob(changed);
    });
  }, [id]);
  return job;
}

export function useOpenJobs(): Job[] {
  const [jobs, setJobs] = useState<Job[]>([]);
  useEffect(() => {
    const load = () => {
      listOpenJobs().then(setJobs, () => setJobs([]));
    };
    load();
    return subscribeJobs(load);
  }, []);
  return jobs;
}
