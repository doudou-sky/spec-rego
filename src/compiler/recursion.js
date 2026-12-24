// L033-recursion: Recursion: rules and functions that depend on themselves, rego_recursion_error.
// The rule graph: one node per rule set, an edge to every rule set a data ref in any of its
// definitions (else chains and the default included) may read. A ref whose path has a variable
// segment where the target has a ground one is a "may" edge. Every rule set on a cycle is
// reported, in module order, as OPA v1.23.0's CheckRecursion reports it.

import { walk } from '../core/ast-walk.js';
import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { refPathText } from '../core/text.js';
import { isNumber, keyOf } from '../core/value.js';

function writtenKey(seg) {
  return isNumber(seg) ? `n:${seg.text}` : keyOf(seg);
}

function treeNodeAt(tree, path) {
  let node = tree;
  for (const seg of path) {
    if (node === undefined) return undefined;
    node = node.children.get(writtenKey(seg));
  }
  return node;
}

function groundPrefixOf(ref) {
  const out = [];
  for (const seg of ref.path) {
    if (seg.kind !== 'Scalar') break;
    out.push(seg.value);
  }
  return out;
}

function collectRuleSets(program) {
  const sets = [];
  const byNode = new Map();
  for (const mod of program.modules) {
    const pkg = mod.package.path.map((s) => s.value);
    for (const rule of mod.rules) {
      const node = treeNodeAt(program.tree, [...pkg, rule.ref.head.name, ...groundPrefixOf(rule.ref)]);
      if (node?.rules && !byNode.has(node)) {
        const entry = { node, path: node.path, edges: [] };
        byNode.set(node, entry);
        sets.push(entry);
      }
    }
  }
  return { sets, byNode };
}

function refEdge(ref, target) {
  const n = Math.min(ref.path.length, target.path.length);
  const binds = [];
  for (let i = 0; i < n; i += 1) {
    const seg = ref.path[i];
    if (seg.kind === 'Scalar') {
      const same = isNumber(seg.value) && isNumber(target.path[i])
        ? seg.value.text === target.path[i].text
        : seg.value === target.path[i];
      if (!same) return null;
    } else if (seg.kind === 'Var') {
      const shown = isNumber(target.path[i]) ? target.path[i].text : JSON.stringify(target.path[i]);
      binds.push(`${seg.name} is ${shown}`);
    } else {
      binds.push(null);
    }
  }
  const may = binds.length > 0;
  const named = binds.filter((b) => b !== null);
  const explain = may && named.length === binds.length
    ? ` (${ref.text} refers to ${refPathText(target.path)} if ${named.join(' and ')})`
    : '';
  return { to: target.node, may, explain };
}

function addEdges(program, sets, byNode) {
  for (const mod of program.modules) {
    const pkg = mod.package.path.map((s) => s.value);
    for (const rule of mod.rules) {
      const entry = byNode.get(
        treeNodeAt(program.tree, [...pkg, rule.ref.head.name, ...groundPrefixOf(rule.ref)]),
      );
      if (!entry) continue;
      walk([rule], (node) => {
        if (node.kind !== 'Ref' || node.head.kind !== 'Var' || node.head.name !== 'data') return;
        for (const target of sets) {
          const edge = refEdge(node, target);
          if (edge === null) continue;
          const prev = entry.edges.find((e) => e.to === edge.to);
          if (!prev) entry.edges.push(edge);
          else if (prev.may && !edge.may) {
            prev.may = false;
            prev.explain = '';
          }
        }
      });
    }
  }
}

function findCycle(start, byNode) {
  const path = [start];
  const edges = [];
  const onPath = new Set([start]);
  const done = new Set();
  const dfs = (cur) => {
    for (const edge of byNode.get(cur)?.edges ?? []) {
      if (edge.to === start) return { cycle: [...path, start], edges: [...edges, edge] };
      if (onPath.has(edge.to) || done.has(edge.to)) continue;
      path.push(edge.to);
      edges.push(edge);
      onPath.add(edge.to);
      const hit = dfs(edge.to);
      if (hit !== null) return hit;
      path.pop();
      edges.pop();
      onPath.delete(edge.to);
    }
    done.add(cur);
    return null;
  };
  return dfs(start);
}

/** The `recursion` stage: every cycle of the rule graph reported. */
export function checkRecursion(program) {
  if (program.tree === null || program.tree === undefined) return;
  const { sets, byNode } = collectRuleSets(program);
  addEdges(program, sets, byNode);
  const errors = [];
  for (const start of sets) {
    const found = findCycle(start.node, byNode);
    if (found === null) continue;
    const mayEdge = found.edges.find((e) => e.may);
    const kind = mayEdge ? 'may be recursive' : 'is recursive';
    const chain = found.cycle.map((n) => refPathText(byNode.get(n).path)).join(' -> ');
    errors.push({
      code: CODES.recursion,
      message: `rule ${refPathText(start.path)} ${kind}: ${chain}${mayEdge?.explain ?? ''}`,
    });
  }
  if (errors.length > 0) throw compileErrors(errors);
}

defineStage('recursion', checkRecursion);
