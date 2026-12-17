import { redirect } from "next/navigation";

import { getSubjects } from "@/lib/subject";
import Welcome from "./Welcome";

export default async function VitejtePage() {
  const subjects = await getSubjects();
  if (subjects.some((s) => !s.archived)) redirect("/");
  return <Welcome />;
}
