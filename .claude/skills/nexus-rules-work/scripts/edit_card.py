#!/usr/bin/env python3
"""Edit one card definition line in packages/cards/data/*.json.

Card data files hold one JSON object per line. This finds the definition line
(`{"id":"<card-id>",...}`, not the Scryfall print record), applies a change and
writes it back with the same indentation, compact separators and trailing comma.

Usage:
  edit_card.py <card-id> --show
  edit_card.py <card-id> --set '{"manaAbility": {"paid": {"costs": ["{1}"], "outputs": ["{U}{R}"]}}}'
  edit_card.py <card-id> --delete activated
  edit_card.py <card-id> --python 'd["activated"] = d["activated"][1:]'

--set merges top-level keys (a key's value is replaced whole). Options combine
and apply in order: --python, --set, --delete. Run from the repo root.
"""
import argparse
import glob
import json
import sys


def find(card_id):
    needle = '{"id":"%s",' % card_id
    hits = []
    for path in sorted(glob.glob('packages/cards/data/*.json')):
        with open(path, encoding='utf-8') as f:
            for n, line in enumerate(f.read().split('\n')):
                if line.strip().startswith(needle):
                    hits.append((path, n))
    return hits


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('card_id')
    ap.add_argument('--show', action='store_true')
    ap.add_argument('--set')
    ap.add_argument('--delete', action='append', default=[])
    ap.add_argument('--python')
    a = ap.parse_args()

    hits = find(a.card_id)
    if len(hits) != 1:
        sys.exit(f'{a.card_id}: found {len(hits)} definition lines {hits}; expected exactly 1')
    path, n = hits[0]
    with open(path, encoding='utf-8') as f:
        lines = f.read().split('\n')
    raw = lines[n]
    stripped = raw.strip()
    indent = raw[: len(raw) - len(raw.lstrip())]
    comma = stripped.endswith(',')
    d = json.loads(stripped.rstrip(','))

    if a.show:
        print(path)
        print(json.dumps(d, indent=2, ensure_ascii=False))
        if not (a.set or a.delete or a.python):
            return
    if a.python:
        exec(a.python, {'json': json}, {'d': d})
    if a.set:
        d.update(json.loads(a.set))
    for key in a.delete:
        if key not in d:
            sys.exit(f'{a.card_id}: no key {key!r} to delete')
        del d[key]

    lines[n] = indent + json.dumps(d, separators=(',', ':'), ensure_ascii=False) + (',' if comma else '')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print(f'{a.card_id}: updated in {path}')


if __name__ == '__main__':
    main()
