// Items grouped by a key, in the order given, as `Map.groupBy` does from Node 21 on, since the
// package supports Node 18.
export const groupBy = <Item, Key>(
  items: Iterable<Item>,
  toKey: (item: Item) => Key,
): Map<Key, Array<Item>> => {
  const groups = new Map<Key, Array<Item>>()

  for (const item of items) {
    const key = toKey(item)
    const group = groups.get(key)

    if (group) {
      group.push(item)
    } else {
      groups.set(key, [item])
    }
  }

  return groups
}
