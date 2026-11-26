from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('labs', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='lab',
            name='docker_image',
            field=models.CharField(blank=True, max_length=255, null=True),
        ),
    ]
