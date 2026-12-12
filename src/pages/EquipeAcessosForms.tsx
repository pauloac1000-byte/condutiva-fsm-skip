import { useEffect, useMemo, useState } from 'react'
import { Loader2, Plus, ShieldCheck, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import {
  atualizarPessoa,
  criarPessoa,
  type EquipeCertificacao,
  type EquipeMembro,
} from '@/services/equipeAcessos'

const PERFIL_OPTIONS: { value: string; label: string }[] = [
  { value: 'gestor', label: 'Gestor' },
  { value: 'lider', label: 'Líder Técnico' },
  { value: 'comercial', label: 'Comercial' },
  { value: 'tecnico', label: 'Técnico' },
  { value: 'parceiro', label: 'Parceiro' },
]

const TIPO_OPTIONS = ['Interno', 'Parceiro'] as const

interface FormValues {
  nome: string
  email: string
  perfil: string
  tipo: (typeof TIPO_OPTIONS)[number]
  cidadeBase: string
  telefone: string
  nrs: EquipeCertificacao[]
}

const EMPTY: FormValues = {
  nome: '',
  email: '',
  perfil: '',
  tipo: 'Interno',
  cidadeBase: '',
  telefone: '',
  nrs: [],
}

interface EquipeFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Pessoa em edição; null = criação. */
  editing: EquipeMembro | null
  onSaved: (resultado?: { emailEnviado?: boolean }) => void
}

export function EquipeFormDialog({ open, onOpenChange, editing, onSaved }: EquipeFormDialogProps) {
  const [values, setValues] = useState<FormValues>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setFormError(null)
    if (editing) {
      setValues({
        nome: editing.nome,
        email: editing.email,
        perfil: editing.perfil,
        tipo: editing.tipo,
        cidadeBase: editing.cidadeBase,
        telefone: editing.telefone,
        nrs: editing.nrs.map((cert) => ({ ...cert })),
      })
    } else {
      setValues(EMPTY)
    }
  }, [open, editing])

  const isEditing = Boolean(editing)

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  function setNr(index: number, patch: Partial<EquipeCertificacao>) {
    setValues((prev) => ({
      ...prev,
      nrs: prev.nrs.map((cert, i) => (i === index ? { ...cert, ...patch } : cert)),
    }))
  }

  function removeNr(index: number) {
    setValues((prev) => ({ ...prev, nrs: prev.nrs.filter((_, i) => i !== index) }))
  }

  const emailValido = useMemo(
    () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()),
    [values.email],
  )

  function validate(): boolean {
    const next: Partial<Record<keyof FormValues, string>> = {}
    if (!values.nome.trim()) next.nome = 'Informe o nome.'
    if (!values.email.trim()) next.email = 'Informe o e-mail.'
    else if (!emailValido) next.email = 'Informe um e-mail válido.'
    if (!values.perfil) next.perfil = 'Selecione o perfil.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!validate() || saving) return
    setSaving(true)
    setFormError(null)
    try {
      if (editing) {
        await atualizarPessoa(editing.id, {
          nome: values.nome,
          tipo: values.tipo,
          cidadeBase: values.cidadeBase,
          telefone: values.telefone,
          nrs: values.nrs,
        })
        onSaved()
      } else {
        const result = await criarPessoa({
          nome: values.nome,
          email: values.email,
          perfil: values.perfil,
          tipo: values.tipo,
          cidadeBase: values.cidadeBase,
          telefone: values.telefone,
          nrs: values.nrs,
        })
        onSaved({ emailEnviado: result.emailEnviado })
      }
      onOpenChange(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível salvar.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar pessoa' : 'Nova pessoa'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Altera o cadastro unificado da pessoa. O e-mail de acesso não muda por aqui.'
              : 'Cria a pessoa e o acesso dela. Um e-mail com link para definir a própria senha é enviado ao final.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="equipe-nome">Nome *</Label>
            <Input
              id="equipe-nome"
              value={values.nome}
              onChange={(e) => setField('nome', e.target.value)}
              autoComplete="off"
              aria-invalid={Boolean(errors.nome)}
            />
            {errors.nome && <p className="text-sm text-destructive">{errors.nome}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="equipe-email">E-mail *</Label>
            <Input
              id="equipe-email"
              type="email"
              value={values.email}
              onChange={(e) => setField('email', e.target.value)}
              autoComplete="off"
              disabled={isEditing}
              aria-invalid={Boolean(errors.email)}
            />
            {isEditing && (
              <p className="text-xs text-muted-foreground">
                O e-mail é o vínculo com o acesso — não é editável depois de criado.
              </p>
            )}
            {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="equipe-perfil">Perfil *</Label>
              <Select
                value={values.perfil}
                onValueChange={(value) => setField('perfil', value)}
                disabled={isEditing}
              >
                <SelectTrigger id="equipe-perfil" aria-invalid={Boolean(errors.perfil)}>
                  <SelectValue placeholder="Selecione…" />
                </SelectTrigger>
                <SelectContent>
                  {PERFIL_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.perfil && <p className="text-sm text-destructive">{errors.perfil}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="equipe-tipo">Tipo</Label>
              <Select
                value={values.tipo}
                onValueChange={(value) => setField('tipo', value as FormValues['tipo'])}
              >
                <SelectTrigger id="equipe-tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPO_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="equipe-cidade">Cidade-base</Label>
              <Input
                id="equipe-cidade"
                value={values.cidadeBase}
                onChange={(e) => setField('cidadeBase', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="equipe-telefone">Telefone</Label>
              <Input
                id="equipe-telefone"
                type="tel"
                value={values.telefone}
                onChange={(e) => setField('telefone', e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>NRs / certificações com validade</Label>
            {values.nrs.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhuma NR registrada.</p>
            )}
            {values.nrs.map((cert, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="w-32 space-y-1">
                  <Label htmlFor={`nr-tipo-${index}`} className="text-xs text-muted-foreground">
                    NR
                  </Label>
                  <Input
                    id={`nr-tipo-${index}`}
                    value={cert.nr}
                    onChange={(e) => setNr(index, { nr: e.target.value })}
                    placeholder="NR-12"
                    autoComplete="off"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label htmlFor={`nr-validade-${index}`} className="text-xs text-muted-foreground">
                    Validade
                  </Label>
                  <Input
                    id={`nr-validade-${index}`}
                    type="date"
                    value={cert.validade}
                    onChange={(e) => setNr(index, { validade: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeNr(index)}
                  aria-label={`Remover NR ${cert.nr || index + 1}`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setField('nrs', [...values.nrs, { nr: '', validade: '' }])}
            >
              <Plus className="size-4" aria-hidden="true" />
              Adicionar NR
            </Button>
          </div>

          {formError && (
            <p className="text-sm font-medium text-destructive" role="alert">
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {editing ? 'Salvar' : 'Criar e enviar e-mail'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
