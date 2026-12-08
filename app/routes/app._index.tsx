import { useLoaderData } from "react-router";
import { ActivityOverview } from "../activity/ActivityViews";
import { loader } from "../activity/read.server";
export { loader };

export default function Dashboard() {
  return <ActivityOverview activities={useLoaderData<typeof loader>()} />;
}
