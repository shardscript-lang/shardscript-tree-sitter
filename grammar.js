/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  ASSIGN: 1,
  TERNARY: 2,
  NULL_COALESCE: 2,
  OR: 3,
  AND: 4,
  EQUALITY: 5,
  COMPARE: 6,
  SHIFT: 7,
  RANGE: 7,
  ADD: 8,
  MULT: 9,
  POW: 10,
  UNARY: 11,
  POSTFIX: 11,
  CALL: 12,
  MEMBER: 12,
};

module.exports = grammar({
  name: 'shardscript',

  extras: $ => [
    /\s/,
    $.comment,
  ],

  word: $ => $.identifier,

  conflicts: $ => [
    [$.default_expression],
    [$.postfix_unary_expression, $.await_expression],
    [$.qualified_identifier, $.type],
    [$.generic_call_expression, $.primary_expression],
    [$._expression, $.generic_call_expression],
  ],

  rules: {
    source_file: $ => seq(
      optional($.shebang),
      repeat(choice(
        $.using_directive,
        $.namespace_declaration,
        $._member_declaration,
      ))
    ),

    // Shebang line, only valid at the very start of the file (see source_file).
    shebang: $ => token(seq('#!', /[^\r\n]*/)),

    comment: $ => token(choice(
      seq('//', /.*/),
      seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/')
    )),

    // Directives & namespace
    using_directive: $ => seq(
      'using',
      field('path', choice($.identifier, $.qualified_identifier)),
      ';'
    ),

    namespace_declaration: $ => seq(
      'namespace',
      field('name', choice($.identifier, $.qualified_identifier)),
      ';'
    ),

    qualified_identifier: $ => prec.left(seq(
      field('scope', choice($.identifier, $.qualified_identifier)),
      choice('.', '::'),
      field('name', $.identifier)
    )),

    // Attributes & modifiers
    attributes: $ => repeat1($.attribute),

    attribute: $ => seq(
      '[',
      field('name', $.identifier),
      optional(seq('(', commaSep($.string_literal), ')')),
      ']'
    ),

    modifier: $ => choice(
      'public',
      'private',
      'protected',
      'internal',
      'static',
      'async',
      'weak'
    ),

    // A member declaration: attributes, modifiers, then the declaration itself.
    _member_declaration: $ => seq(
      optional($.attributes),
      repeat($.modifier),
      choice(
        $.struct_declaration,
        $.interface_declaration,
        $.enum_declaration,
        $.function_declaration,
        $.constructor_declaration,
        $.drop_declaration,
        $.operator_declaration,
        $.delegate_declaration,
        $.field_declaration,
        $.property_declaration,
        $.indexer_declaration,
      )
    ),

    // Type declarations
    struct_declaration: $ => seq(
      'struct',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      optional($.where_clauses),
      optional(seq(':', field('base_types', $.base_types))),
      choice(field('body', $.declaration_block), ';')
    ),

    interface_declaration: $ => seq(
      'interface',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      optional($.where_clauses),
      choice(field('body', $.declaration_block), ';')
    ),

    enum_declaration: $ => seq(
      'enum',
      field('name', $.identifier),
      optional(seq(':', choice('flags', 'int'))),
      choice(field('body', $.enum_body), ';')
    ),

    enum_body: $ => seq(
      '{',
      commaSep($.enum_member),
      optional(','),
      '}'
    ),

    enum_member: $ => seq(
      field('name', $.identifier),
      optional(seq('=', field('value', $._expression)))
    ),

    declaration_block: $ => seq(
      '{',
      repeat($._member_declaration),
      '}'
    ),

    base_types: $ => commaSep1($.type),

    where_clauses: $ => repeat1($.where_clause),

    where_clause: $ => seq(
      'where',
      field('name', $.identifier),
      ':',
      field('constraints', commaSep1($.type))
    ),

    field_declaration: $ => seq(
      field('name', $.identifier),
      ':',
      field('type', $.type),
      optional(seq('=', field('value', $._expression))),
      ';'
    ),

    // Properties: name -> Type { get; set; } [= initializer;]
    property_declaration: $ => seq(
      field('name', $.identifier),
      '->',
      field('type', $.type),
      '{',
      repeat($.accessor_declaration),
      '}',
      optional(seq('=', field('value', $._expression), ';'))
    ),

    // Indexers: name[params] -> Type { get; set; }
    indexer_declaration: $ => seq(
      field('name', $.identifier),
      field('parameters', $.indexer_parameter_list),
      '->',
      field('type', $.type),
      '{',
      repeat($.accessor_declaration),
      '}'
    ),

    accessor_declaration: $ => seq(
      field('kind', choice('get', 'set')),
      choice(
        ';',
        $.block,
        seq($.arrow_body, ';')
      )
    ),

    // Functions
    function_declaration: $ => seq(
      'func',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      field('parameters', $.parameter_list),
      optional(seq('->', field('return_type', $.type))),
      optional($.where_clauses),
      choice(
        field('body', $.block),
        seq($.arrow_body, ';'),
        ';'
      )
    ),

    constructor_declaration: $ => seq(
      'new',
      field('parameters', $.parameter_list),
      choice(
        field('body', $.block),
        seq($.arrow_body, ';'),
        ';'
      )
    ),

    // Finalizer: `drop { ... }` or `drop => expr;` — no parameters, no return type.
    drop_declaration: $ => seq(
      'drop',
      choice(
        field('body', $.block),
        seq($.arrow_body, ';')
      )
    ),

    operator_declaration: $ => seq(
      'operator',
      field('operator', $.overloadable_operator),
      field('parameters', $.parameter_list),
      '->',
      field('return_type', $.type),
      choice(
        field('body', $.block),
        seq($.arrow_body, ';'),
        ';'
      )
    ),

    overloadable_operator: $ => choice(
      '+', '-', '*', '/', '%', '^',
      '+=', '-=', '*=', '/=', '%=', '^=',
      'or', 'and', '|', '&', '>>', '<<',
      '==', '!=', '>', '>=', '<', '<=',
      '++', '--', '!', 'as', '.',
    ),

    delegate_declaration: $ => seq(
      'delegate',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameters)),
      field('parameters', $.parameter_list),
      '->',
      field('return_type', $.type),
      optional($.where_clauses),
      ';'
    ),

    arrow_body: $ => seq(
      '=>',
      field('value', $._expression)
    ),

    parameter_list: $ => seq(
      '(',
      commaSep($.parameter),
      ')'
    ),

    indexer_parameter_list: $ => seq(
      '[',
      commaSep($.parameter),
      ']'
    ),

    lambda_parameter_list: $ => seq(
      '|',
      commaSep($.parameter),
      '|'
    ),

    parameter: $ => seq(
      field('name', $.identifier),
      optional(seq(':', field('type', $.type)))
    ),

    type_parameters: $ => seq(
      '<',
      commaSep1($.type_parameter),
      '>'
    ),

    type_parameter: $ => field('name', $.identifier),

    type_arguments: $ => seq(
      '<',
      commaSep1($.type),
      '>'
    ),

    // Types
    type: $ => choice(
      $.primitive_type,
      $.generic_type,
      $.nullable_type,
      $.self_type,
      $.identifier,
      $.qualified_identifier,
      $.array_type
    ),

    generic_type: $ => prec(1, seq(
      choice($.identifier, $.qualified_identifier, $.self_type),
      field('type_arguments', $.type_arguments)
    )),

    nullable_type: $ => prec(2, seq(
      $.type,
      '?'
    )),

    array_type: $ => prec(3, seq(
      $.type,
      '[',
      ']'
    )),

    self_type: $ => 'self',

    primitive_type: $ => choice(
      'void',
      'var',
      'int',
      'float',
      'byte',
      'nint',
      'char',
      'string',
      'bool'
    ),

    // Statements
    block: $ => seq(
      '{',
      repeat($._statement),
      '}'
    ),

    _statement: $ => choice(
      $.variable_declaration,
      $.defer_statement,
      $.return_statement,
      $.if_statement,
      $.while_statement,
      $.until_statement,
      $.for_statement,
      $.break_statement,
      $.continue_statement,
      $.throw_statement,
      $.try_statement,
      $.empty_statement,
      $.expression_statement
    ),

    empty_statement: $ => ';',

    variable_declaration: $ => prec(3, seq(
      field('name', $.identifier),
      choice(
        seq(':=', field('value', $._expression)),
        seq(':', field('type', $.type), optional(seq('=', field('value', $._expression))))
      ),
      ';'
    )),

    defer_statement: $ => seq(
      'defer',
      choice(
        field('body', $.block),
        $.variable_declaration,
        seq($._expression, ';')
      )
    ),

    return_statement: $ => seq(
      'return',
      optional($._expression),
      ';'
    ),

    if_statement: $ => prec.right(seq(
      choice('if', 'unless'),
      field('condition', $._expression),
      field('consequence', $.block),
      optional(seq('else', field('alternative', choice($.block, $.if_statement))))
    )),

    // Conditional expression: `if cond then a else b` (else is optional).
    if_expression: $ => prec.right(seq(
      'if',
      field('condition', $._expression),
      'then',
      field('then', $._expression),
      optional(seq('else', field('else', $._expression)))
    )),

    while_statement: $ => seq(
      'while',
      field('condition', $._expression),
      field('body', $.block)
    ),

    until_statement: $ => seq(
      'until',
      field('condition', $._expression),
      field('body', $.block)
    ),

    for_statement: $ => seq(
      'for',
      field('variable', $.identifier),
      'in',
      field('range', $._expression),
      field('body', $.block)
    ),

    break_statement: $ => seq('break', optional($.identifier), ';'),
    continue_statement: $ => seq('continue', optional($.identifier), ';'),
    throw_statement: $ => seq('throw', optional($._expression), ';'),

    try_statement: $ => seq(
      'try',
      field('body', $.block),
      repeat1($.catch_clause)
    ),

    catch_clause: $ => seq(
      'catch',
      optional(choice(
        seq(field('name', $.identifier), ':', field('type', $.type)),
        field('type', $.type)
      )),
      field('body', $.block)
    ),

    expression_statement: $ => seq(
      $._expression,
      ';'
    ),

    // Expressions
    _expression: $ => choice(
      $.assignment_expression,
      $.binary_expression,
      $.unary_expression,
      $.postfix_unary_expression,
      $.await_expression,
      $.try_expression,
      $.cast_expression,
      $.is_expression,
      $.new_expression,
      $.member_expression,
      $.call_expression,
      $.generic_call_expression,
      $.index_expression,
      $.range_expression,
      $.lambda_expression,
      $.default_expression,
      $.if_expression,
      $.primary_expression
    ),

    assignment_expression: $ => prec.right(PREC.ASSIGN, seq(
      field('left', choice($.identifier, $.member_expression, $.index_expression)),
      field('operator', choice('=', '+=', '-=', '*=', '/=', '%=', '^=')),
      field('right', $._expression)
    )),

    binary_expression: $ => {
      const table = [
        [PREC.OR, choice('or', '|')],
        [PREC.AND, choice('and', '&')],
        [PREC.EQUALITY, choice('==', '!=')],
        [PREC.COMPARE, choice('<', '<=', '>', '>=')],
        [PREC.SHIFT, choice('<<', '>>')],
        [PREC.ADD, choice('+', '-')],
        [PREC.MULT, choice('*', '/', '%')],
        [PREC.POW, '^'],
        [PREC.NULL_COALESCE, '??']
      ];

      return choice(...table.map(([precedence, operator]) =>
        prec.left(precedence, seq(
          field('left', $._expression),
          field('operator', operator),
          field('right', $._expression)
        ))
      ));
    },

    range_expression: $ => prec.left(PREC.RANGE, seq(
      field('start', $._expression),
      choice('..', '..&'),
      field('end', $._expression)
    )),

    cast_expression: $ => prec.left(PREC.EQUALITY, seq(
      field('value', $._expression),
      'as',
      field('target', $.type)
    )),

    is_expression: $ => prec.left(PREC.EQUALITY, seq(
      field('value', $._expression),
      'is',
      field('target', $.type)
    )),

    new_expression: $ => prec(PREC.CALL, seq(
      'new',
      field('type', $.type),
      choice(
        seq('[', field('size', $._expression), ']'),
        field('arguments', $.argument_list)
      )
    )),

    unary_expression: $ => prec.right(PREC.UNARY, seq(
      field('operator', choice('-', '+', '!', 'not', '++', '--')),
      field('argument', $._expression)
    )),

    postfix_unary_expression: $ => prec.left(PREC.POSTFIX, seq(
      field('argument', $._expression),
      field('operator', choice('++', '--'))
    )),

    await_expression: $ => prec(PREC.UNARY, seq(
      'await',
      field('argument', $._expression)
    )),

    try_expression: $ => prec.right(PREC.UNARY, seq(
      'try',
      field('argument', $._expression)
    )),

    lambda_expression: $ => seq(
      field('parameters', $.lambda_parameter_list),
      choice(
        field('body', $.arrow_body),
        field('body', $.block)
      )
    ),

    // Linked expressions
    member_expression: $ => prec.left(PREC.MEMBER, seq(
      field('object', $._expression),
      choice('.', '::'),
      field('property', $.identifier)
    )),

    call_expression: $ => prec.left(PREC.CALL, seq(
      field('function', $._expression),
      field('arguments', $.argument_list)
    )),

    generic_call_expression: $ => prec.dynamic(1, seq(
      field('function', choice($.identifier, $.member_expression)),
      field('type_arguments', $.type_arguments),
      field('arguments', $.argument_list)
    )),

    index_expression: $ => prec.left(PREC.CALL, seq(
      field('object', $._expression),
      '[',
      field('index', $._expression),
      ']'
    )),

    argument_list: $ => seq(
      '(',
      commaSep($._expression),
      ')'
    ),

    primary_expression: $ => choice(
      $.identifier,
      $.this_expression,
      $.number_literal,
      $.string_literal,
      $.char_literal,
      $.boolean_literal,
      $.null_literal,
      $.parenthesized_expression,
      $.array_literal
    ),

    this_expression: $ => choice('this', 'self'),

    array_literal: $ => seq(
      '[',
      commaSep($._expression),
      optional(','),
      ']'
    ),

    parenthesized_expression: $ => seq(
      '(',
      $._expression,
      ')'
    ),

    default_expression: $ => seq(
      'default',
      optional(seq('(', field('type', $.type), ')'))
    ),

    // Literals
    identifier: $ => new RegExp('[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*', 'u'),

    // A leading digit followed by any run of the lexer's "number symbols"
    // (digits, hex letters, base-prefix letters, volume-suffix letters
    // k/m/g/t/p), backtick digit separators, and one optional fractional part.
    // Radix digits and suffixes are validated semantically, not lexically.
    number_literal: $ => token(
      /\d[0-9a-fA-F`kKmMgGtTpPxXdDbB]*(\.\d[0-9a-fA-F`kKmMgGtTpPxXdDbB]*)?/
    ),

    string_literal: $ => seq(
      '"',
      repeat(choice(/[^"\\]+/, /\\(u[0-9a-fA-F]{4}|.)/)),
      '"'
    ),

    char_literal: $ => seq(
      "'",
      choice(/[^'\\]/, /\\(u[0-9a-fA-F]{4}|.)/),
      "'"
    ),

    boolean_literal: $ => choice('true', 'false'),

    null_literal: $ => choice('null', 'nil')
  }
});

function commaSep(rule) {
  return optional(commaSep1(rule));
}

function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}