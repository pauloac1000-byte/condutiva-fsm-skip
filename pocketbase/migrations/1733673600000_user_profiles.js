/// <reference path="../pb_data/types.d.ts" />
/**
 * Cria a collection `user_profiles` (usuário autenticado → papel do sistema
 * e vínculo com o cadastro de pessoas) e semeia as contas de demonstração
 * (um usuário por papel, senhas padrão de demo) para testar todas as telas.
 */
migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')

    // ---- Collection user_profiles (idempotente) ----
    let profiles
    try {
      profiles = app.findCollectionByNameOrId('user_profiles')
    } catch {
      profiles = new Collection({
        type: 'base',
        name: 'user_profiles',
        listRule: '@request.auth.id != "" && user = @request.auth.id',
        viewRule: '@request.auth.id != "" && user = @request.auth.id',
        createRule: '',
        updateRule: '',
        deleteRule: '',
        indexes: ['CREATE UNIQUE INDEX idx_user_profiles_user ON user_profiles (user)'],
        fields: [
          { type: 'autodate', name: 'created', onCreate: true },
          { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
          {
            type: 'relation',
            name: 'user',
            required: true,
            collectionId: users.id,
            maxSelect: 1,
            cascadeDelete: true,
          },
          {
            type: 'select',
            name: 'role',
            required: true,
            maxSelect: 1,
            values: ['gestor', 'lider', 'comercial', 'tecnico', 'parceiro'],
          },
          { type: 'text', name: 'personId', max: 50 },
        ],
      })
      app.save(profiles)
    }

    // ---- Contas de demonstração (um papel cada) ----
    const demoAccounts = [
      { email: 'gestor@condutiva.com.br', name: 'Rafael Duarte', role: 'gestor', personId: '' },
      { email: 'lider@condutiva.com.br', name: 'Marina Costa', role: 'lider', personId: 'tec-08' },
      {
        email: 'comercial@condutiva.com.br',
        name: 'Camila Ferraz',
        role: 'comercial',
        personId: '',
      },
      {
        email: 'carlos@condutiva.com.br',
        name: 'Carlos Mendes',
        role: 'tecnico',
        personId: 'tec-01',
      },
      {
        email: 'bruno@eletropar.com.br',
        name: 'Bruno Rocha',
        role: 'parceiro',
        personId: 'tec-06',
      },
    ]

    for (const account of demoAccounts) {
      let record
      try {
        record = app.findAuthRecordByEmail(users, account.email)
      } catch {
        record = new Record(users)
        record.set('email', account.email)
        record.set('password', 'Condutiva@2026')
        record.set('verified', true)
        app.save(record)
      }
      if (record.get('name') !== account.name) {
        record.set('name', account.name)
        app.save(record)
      }

      let profileRecord
      try {
        profileRecord = app.findFirstRecordByFilter('user_profiles', 'user = {:uid}', {
          uid: record.id,
        })
      } catch {
        profileRecord = new Record(profiles)
        profileRecord.set('user', record.id)
      }
      profileRecord.set('role', account.role)
      profileRecord.set('personId', account.personId)
      app.save(profileRecord)
    }
  },
  (app) => {
    try {
      const profiles = app.findCollectionByNameOrId('user_profiles')
      app.delete(profiles)
    } catch {
      // Nada a reverter.
    }
  },
)
