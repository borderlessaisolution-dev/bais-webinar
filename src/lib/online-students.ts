type Connection = { identity: string; name?: string };
export type OnlineStudent = { id: string; name: string };

export function onlineStudents(connections: Iterable<Connection>): OnlineStudent[] {
  const names = new Map<string, string>();
  for (const { identity, name } of connections) {
    // /api/join assigns registrationId~device. Staff and services do not use this format.
    const separator = identity.lastIndexOf("~");
    if (separator <= 0 || separator === identity.length - 1) continue;
    const id = identity.slice(0, separator);
    if (!names.get(id)) names.set(id, name?.trim() || "");
  }
  return Array.from(names, ([id, name]) => ({ id, name: name || "未填写姓名" }));
}
