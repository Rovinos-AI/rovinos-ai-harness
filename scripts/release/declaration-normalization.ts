// SPDX-License-Identifier: Apache-2.0
import * as ts from "typescript";

// Edit only AST-selected member spans so unrelated declaration text stays exact.
function sortedMemberReplacement<Member extends ts.Node>(
  source: ts.SourceFile,
  members: readonly Member[],
  memberKey: (member: Member) => string,
): { readonly start: number; readonly end: number; readonly text: string } | undefined {
  if (members.length < 2) {
    return undefined;
  }
  const original = members.map((node) => ({
    node,
    key: memberKey(node),
    text: node.getText(source),
  }));
  const sorted = [...original].sort((left, right) => {
    if (left.key < right.key) {
      return -1;
    }
    if (left.key > right.key) {
      return 1;
    }
    return 0;
  });
  if (sorted.every((member, index) => member.node === original[index]?.node)) {
    return undefined;
  }
  const separators = members.slice(0, -1).map((member, index) => {
    const next = members[index + 1];
    if (next === undefined) {
      throw new Error("Declaration member separator is missing.");
    }
    return source.text.slice(member.getEnd(), next.getStart(source));
  });
  return {
    start: members[0]?.getStart(source) ?? 0,
    end: members.at(-1)?.getEnd() ?? 0,
    text: sorted.map((member, index) => `${member.text}${separators[index] ?? ""}`).join(""),
  };
}

function isStringLiteralTypeNode(
  member: ts.TypeNode,
): member is ts.LiteralTypeNode & { readonly literal: ts.StringLiteralLike } {
  return ts.isLiteralTypeNode(member) && ts.isStringLiteralLike(member.literal);
}

/** Canonicalize only semantically unordered enum members and string-literal unions. */
export function normalizeDeclarationText(declaration: string): string {
  const source = ts.createSourceFile(
    "public-api.d.ts",
    declaration,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const replacements: {
    readonly start: number;
    readonly end: number;
    readonly text: string;
  }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isUnionTypeNode(node) && node.types.every(isStringLiteralTypeNode)) {
      const replacement = sortedMemberReplacement(
        source,
        node.types,
        (member) => member.literal.text,
      );
      if (replacement !== undefined) {
        replacements.push(replacement);
      }
    } else if (
      ts.isTypeReferenceNode(node) &&
      ts.isQualifiedName(node.typeName) &&
      ts.isIdentifier(node.typeName.left) &&
      node.typeName.left.text === "z" &&
      node.typeName.right.text === "ZodEnum"
    ) {
      const enumMembers = node.typeArguments?.[0];
      if (
        enumMembers !== undefined &&
        ts.isTypeLiteralNode(enumMembers) &&
        enumMembers.members.every(ts.isPropertySignature)
      ) {
        const replacement = sortedMemberReplacement(source, enumMembers.members, (member) =>
          member.name.getText(source),
        );
        if (replacement !== undefined) {
          replacements.push(replacement);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return replacements
    .sort((left, right) => right.start - left.start)
    .reduce(
      (text, replacement) =>
        `${text.slice(0, replacement.start)}${replacement.text}${text.slice(replacement.end)}`,
      declaration,
    );
}
