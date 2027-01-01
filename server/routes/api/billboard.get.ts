import { defineEventHandler } from "h3";

import { requireVerifiedUser } from "../../lib/access.js";
import { listHomeBillboardSlides } from "../../lib/home-billboard.js";
import { json } from "../../lib/mesobe.js";

export default defineEventHandler(async (event) => {
  const user = await requireVerifiedUser(event.req);
  if (user instanceof Response) return user;
  return json(await listHomeBillboardSlides());
});
