"""
Critérios do checklist de captação viram registros editáveis.

Os checks existentes são convertidos do valor textual do enum para os novos
registros, preservando o histórico já salvo.
"""

import django.db.models.deletion
from django.db import migrations, models


CRITERIOS_INICIAIS = [
    ("foto_capa", "Foto de Capa"),
    ("foto_x_menu", "Foto X-Menu"),
    ("cozinha", "Cozinha"),
    ("aparencia_cenario", "Aparência e Cenário"),
    ("bastidores", "Bastidores"),
]


def criar_criterios_e_converter_checks(apps, schema_editor):
    CaptacaoCriterio = apps.get_model("captacao", "CaptacaoCriterio")
    CaptacaoItemCheck = apps.get_model("captacao", "CaptacaoItemCheck")

    por_chave = {
        chave: CaptacaoCriterio.objects.create(nome=nome, ordem=ordem)
        for ordem, (chave, nome) in enumerate(CRITERIOS_INICIAIS, start=1)
    }
    for check in CaptacaoItemCheck.objects.all():
        check.criterio_novo = por_chave[check.criterio]
        check.save(update_fields=["criterio_novo"])


class Migration(migrations.Migration):
    dependencies = [
        ("captacao", "0004_captacaoitem_conteudo_captacaosessao_aprovado_em_and_more"),
    ]

    operations = [
        migrations.CreateModel(
            name="CaptacaoCriterio",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("nome", models.CharField(max_length=60)),
                ("ordem", models.PositiveSmallIntegerField(default=0)),
                ("ativo", models.BooleanField(default=True)),
            ],
            options={"ordering": ["ordem", "id"]},
        ),
        migrations.AddField(
            model_name="captacaoitemcheck",
            name="criterio_novo",
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="captacao.captacaocriterio",
            ),
        ),
        migrations.RunPython(criar_criterios_e_converter_checks, migrations.RunPython.noop),
        migrations.AlterUniqueTogether(
            name="captacaoitemcheck",
            unique_together=set(),
        ),
        migrations.RemoveField(
            model_name="captacaoitemcheck",
            name="criterio",
        ),
        migrations.RenameField(
            model_name="captacaoitemcheck",
            old_name="criterio_novo",
            new_name="criterio",
        ),
        migrations.AlterField(
            model_name="captacaoitemcheck",
            name="criterio",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="checks",
                to="captacao.captacaocriterio",
            ),
        ),
        migrations.AlterUniqueTogether(
            name="captacaoitemcheck",
            unique_together={("item", "criterio")},
        ),
    ]
