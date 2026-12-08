import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../lib/server/request-auth";
import { loadNotificationItems } from "../../../lib/server/notifications";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user, profile } = await requireRole(request, ["admin", "specialist", "client"]);
    const search = request.nextUrl.searchParams;
    const limit = Number(search.get("limit") ?? 100);
    const includeArchived = search.get("archived") === "true";
    let items = await loadNotificationItems(user.id, profile.role, Number.isFinite(limit) ? limit : 100, includeArchived);

    const category = search.get("category");
    const priority = search.get("priority");
    const read = search.get("read");
    const query = search.get("q")?.trim().toLocaleLowerCase("pt-BR");
    const from = search.get("from");
    const to = search.get("to");
    const assignee = search.get("assignee");
    const workStatus = search.get("workStatus");

    if (category) items = items.filter((item) => item.eventType === category);
    if (profile.role !== "client" && priority) items = items.filter((item) => item.priority === priority);
    if (read === "unread") items = items.filter((item) => !item.readAt);
    if (read === "read") items = items.filter((item) => Boolean(item.readAt));
    if (from) items = items.filter((item) => item.createdAt >= from);
    if (to) items = items.filter((item) => item.createdAt.slice(0, 10) <= to);
    if (profile.role !== "client") {
      if (assignee === "unassigned") items = items.filter((item) => !item.workItem?.assigned_to);
      else if (assignee) items = items.filter((item) => item.workItem?.assigned_to === assignee);
      if (workStatus) items = items.filter((item) => item.workItem?.status === workStatus);
    }
    if (query) items = items.filter((item) => `${item.title} ${item.summary} ${item.customerName ?? ""} ${item.location ?? ""}`.toLocaleLowerCase("pt-BR").includes(query));

    const assignees = profile.role === "client" ? [] : [...new Map(items.map((item) => item.workItem).filter((workItem) => workItem?.assigned_to).map((workItem) => [workItem!.assigned_to!, { id: workItem!.assigned_to!, name: workItem!.assignee_name ?? "Equipe" }])).values()];
    return NextResponse.json({ items, assignees });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível carregar as notificações.") }, { status: errorStatus(error) });
  }
}
