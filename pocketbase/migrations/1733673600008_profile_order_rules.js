/// <reference path="../pb_data/types.d.ts" />
/**
 * Vínculo usuário↔pessoa + regras de acesso por perfil nas ordens.
 *
 * 1) O vínculo já existia: user_profiles tem user (relation→users, único),
 *    role (gestor/lider/comercial/tecnico/parceiro) e personId (seed_ref tipo
 *    tec-01 da coleção pessoas). Para as REGRAS DE API atravessarem a partir do
 *    usuário autenticado (o PocketBase não faz back-reference de users para
 *    user_profiles), este migration:
 *      a. acrescenta user_profiles.pessoa (relation→pessoas), preenchida
 *         idempotente a partir do personId existente;
 *      b. acrescenta users.profile (relation→user_profiles), preenchida
 *         idempotente a partir de user_profiles.user — é o campo pelo qual as
 *         regras leem @request.auth.profile.role / .pessoa.
 *
 * 2) Regras de API (valendo em qualquer cópia do projeto):
 *    - ordens_servico: Técnico e Parceiro só listam/veem OS atribuídas à sua
 *      pessoa; Líder, Gestor e Comercial veem todas. Escrita continua
 *      liberada para autenticados (não complicar).
 *    - Related reads da OS (ordem_entregaveis, ordem_aceites,
 *      estoque_movimentacoes, ofertas_parceiro): mesmo recorte, via
 *      ordem.tecnico — os registros dessas coleções referenciam a OS em `ordem`.
 *
 * intocadas: sync_log, offline_media e as demais coleções — a regra
 * "autenticado lê tudo" da migração 1733673600007 segue valendo onde o perfil
 * não restringe.
 */
migrate(
  (app) => {
    // ── 1a. user_profiles.pessoa ─────────────────────────────────────────
    const profiles = app.findCollectionByNameOrId('user_profiles')
    if (!profiles.fields.getByName('pessoa')) {
      profiles.fields.add(
        new RelationField({
          name: 'pessoa',
          collectionId: app.findCollectionByNameOrId('pessoas').id,
          maxSelect: 1,
        }),
      )
      app.save(profiles)
    }

    const rows = app.findRecordsByFilter('user_profiles', "pessoa = ''", '', 0, 0)
    rows.forEach((row) => {
      const personId = row.getString('personId')
      if (!personId) return
      try {
        const person = app.findFirstRecordByFilter('pessoas', "seed_ref = '" + personId + "'")
        row.set('pessoa', person.id)
        app.save(row)
      } catch (_) {
        // personId sem pessoa correspondente (ex.: comercial): segue sem vínculo.
      }
    })

    // ── 1b. users.profile ────────────────────────────────────────────────
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    if (!users.fields.getByName('profile')) {
      users.fields.add(
        new RelationField({
          name: 'profile',
          collectionId: profiles.id,
          maxSelect: 1,
        }),
      )
      app.save(users)
    }

    const usuarios = app.findRecordsByFilter('_pb_users_auth_', "profile = ''", '', 0, 0)
    usuarios.forEach((user) => {
      try {
        const profile = app.findFirstRecordByFilter('user_profiles', "user = '" + user.id + "'")
        user.set('profile', profile.id)
        app.save(user)
      } catch (_) {
        // Usuário sem perfil no user_profiles: segue sem vínculo.
      }
    })

    // ── 2. Regras de API por perfil ──────────────────────────────────────
    // Perfil do requisitante via @request.auth.profile; quando o usuário não
    // tem profile (ou role fora de técnico/parceiro), o primeiro ramo é
    // verdadeiro e ele vê tudo — Gestor/Líder/Comercial não mudam nada.
    const naoRestrito =
      "@request.auth.profile.role != 'tecnico' && @request.auth.profile.role != 'parceiro'"
    const ehTecnicoOuParceiro =
      "@request.auth.profile.role = 'tecnico' || @request.auth.profile.role = 'parceiro'"
    const temPessoa = "@request.auth.profile.pessoa.id != ''"

    const ruleOrdens =
      "@request.auth.id != '' && ((" +
      naoRestrito +
      ') || (' +
      ehTecnicoOuParceiro +
      ' && ' +
      temPessoa +
      ' && @request.auth.profile.pessoa.id = tecnico))'

    const ruleRelacionadas =
      "@request.auth.id != '' && ((" +
      naoRestrito +
      ') || (' +
      ehTecnicoOuParceiro +
      ' && ' +
      temPessoa +
      ' && @request.auth.profile.pessoa.id = ordem.tecnico.id))'

    const applyRules = (name, rule) => {
      const col = app.findCollectionByNameOrId(name)
      col.listRule = rule
      col.viewRule = rule
      app.save(col)
    }

    applyRules('ordens_servico', ruleOrdens)
    applyRules('ordem_entregaveis', ruleRelacionadas)
    applyRules('ordem_aceites', ruleRelacionadas)
    applyRules('estoque_movimentacoes', ruleRelacionadas)
    applyRules('ofertas_parceiro', ruleRelacionadas)
  },
  (app) => {
    // Rollback: restaura "autenticado lê tudo" e remove os campos do vínculo.
    const names = [
      'ordens_servico',
      'ordem_entregaveis',
      'ordem_aceites',
      'estoque_movimentacoes',
      'ofertas_parceiro',
    ]
    names.forEach((name) => {
      try {
        const col = app.findCollectionByNameOrId(name)
        col.listRule = "@request.auth.id != ''"
        col.viewRule = "@request.auth.id != ''"
        app.save(col)
      } catch (_) {}
    })
    try {
      const users = app.findCollectionByNameOrId('_pb_users_auth_')
      const profile = users.fields.getByName('profile')
      if (profile) {
        users.fields.removeByName('profile')
        app.save(users)
      }
    } catch (_) {}
    try {
      const profiles = app.findCollectionByNameOrId('user_profiles')
      const pessoa = profiles.fields.getByName('pessoa')
      if (pessoa) {
        profiles.fields.removeByName('pessoa')
        app.save(profiles)
      }
    } catch (_) {}
  },
)
