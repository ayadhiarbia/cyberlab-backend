from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):

    dependencies = [
        ('ctf', '0001_initial'),
    ]

    operations = [
        migrations.AlterUniqueTogether(
            name='ctfsubmission',
            unique_together=set(),
        ),
        migrations.AddConstraint(
            model_name='ctfsubmission',
            constraint=models.UniqueConstraint(
                fields=('user', 'challenge'),
                condition=Q(is_correct=True),
                name='unique_correct_ctf_submission',
            ),
        ),
    ]
