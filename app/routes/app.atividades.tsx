import { useLoaderData } from "react-router";
import { ActivityHistory } from "../activity/ActivityViews";
import { loader } from "../activity/read.server";
export { loader };
export default function Activities() {
  return <ActivityHistory activities={useLoaderData<typeof loader>()} />;
}
