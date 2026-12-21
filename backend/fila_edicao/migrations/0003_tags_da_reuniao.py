"""
Troca as 4 tags provisórias da Fila de Edições pelas 5 definidas na reunião.

Ordem: a tag de menor `ordem` é a de entrada (usada quando a captação é
aprovada). Como a captação já foi gravada, a entrada é "Gravado mas não
editado...".

As tags antigas são identificadas pela `ordem` (no banco de dev os nomes
estavam com acentuação corrompida). Itens que já estavam na fila são
movidos para a tag equivalente antes de apagar as antigas.
"""

from django.db import migrations

TAGS_REUNIAO = [
    ("Gravado mas não editado...", 1),
    ("Editado", 2),
    ("Pronto!", 3),
    ("Atrasado", 4),
    ("Não foi gravado.", 5),
]

# ordem da tag provisória -> nome da tag nova equivalente
EQUIVALENCIA = {
    1: "Gravado mas não editado...",  # A Editar
    2: "Gravado mas não editado...",  # Em Edição
    3: "Editado",                     # Revisão Interna
    4: "Pronto!",                     # Finalizado
}


def trocar_tags(apps, schema_editor):
    FilaEdicaoTag = apps.get_model("fila_edicao", "FilaEdicaoTag")
    ConteudoEdicao = apps.get_model("fila_edicao", "ConteudoEdicao")

    nomes_novos = [nome for nome, _ in TAGS_REUNIAO]
    antigas = list(FilaEdicaoTag.objects.exclude(nome__in=nomes_novos))

    novas = {}
    for nome, ordem in TAGS_REUNIAO:
        tag, _ = FilaEdicaoTag.objects.update_or_create(nome=nome, defaults={"ordem": ordem})
        novas[nome] = tag

    for antiga in antigas:
        destino = novas[EQUIVALENCIA.get(antiga.ordem, TAGS_REUNIAO[0][0])]
        ConteudoEdicao.objects.filter(tag_edicao=antiga).update(tag_edicao=destino)
        antiga.delete()


class Migration(migrations.Migration):
    dependencies = [
        ("fila_edicao", "0002_initial"),
    ]

    operations = [
        migrations.RunPython(trocar_tags, migrations.RunPython.noop),
    ]
