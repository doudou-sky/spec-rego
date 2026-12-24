// L033-recursion: rules and functions that depend on themselves.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query = 'x := data.test.p') => rego({ modules, query });
const recursive = (modules, message) => assert.throws(
  () => run(modules),
  (err) => err.code === 'rego_recursion_error' && err.message === message,
);

test('a rule that reads itself', () => {
  recursive(['package test\np := p'], 'rule data.test.p is recursive: data.test.p -> data.test.p');
});

test('mutual recursion reports both rules', () => {
  assert.throws(
    () => run(['package test\np := q\nq := p']),
    (err) => err.code === 'rego_recursion_error'
      && err.errors[0].message === 'rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.p',
  );
});

test('a function that calls itself', () => {
  recursive(
    ['package test\np := f(1)\nf(x) := f(x)'],
    'rule data.test.f is recursive: data.test.f -> data.test.f',
  );
});

test('a variable segment is may-be-recursive', () => {
  recursive(
    ['package test\np := data.test[k]\nk := "p"'],
    'rule data.test.p may be recursive: data.test.p -> data.test.p',
  );
});

test('a three-rule cycle', () => {
  recursive(
    ['package test\np := q\nq := r\nr := p'],
    'rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.r -> data.test.p',
  );
});

test('recursion across packages', () => {
  recursive(
    ['package a\np := data.b.q', 'package b\nq := data.a.p'],
    'rule data.a.p is recursive: data.a.p -> data.b.q -> data.a.p',
  );
});

test('reading a parent document that contains the rule', () => {
  recursive(['package test\np := data.test'], 'rule data.test.p is recursive: data.test.p -> data.test.p');
});

test('chains and diamonds are not recursion', () => {
  const modules = ['package test\np := q + r\nq := s\nr := s\ns := 1'];
  assert.match(run(modules), /"x":2/);
});
